import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { createLogSink } from '../../src/main/diagnostics/log'
import { registerMaskedLiteral, resetScrubSet } from '../../src/main/diagnostics/scrub'
import { renderDiagnosticsSnapshot, type SnapshotInput } from '../../src/main/diagnostics/snapshot'
import type { JournalRecord } from '../../src/main/write/journal'
import type { BackupSummary } from '../../src/shared/backups'
import type { AppState } from '../../src/shared/ipc/state'
import type { ScanResult } from '../../src/shared/scan'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'
import { availabilityOf } from '../support/scan-fixtures'

/**
 * Copy diagnostics' text, without a clipboard or a database: the sections in
 * `diagnostics.md`'s fixed order, the journal rows that matter, and a tail that
 * never pushes the header out of the 512 KB ceiling.
 */

const homes: FixtureHome[] = []
const directories: string[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  homes.push(home)
  return home
}

const logDirectory = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'agent-hub-snapshot-'))
  directories.push(directory)
  return directory
}

const usableBackup = (id: string): BackupSummary => ({
  id,
  usable: true,
  createdAt: '2026-11-23T09:00:00.000Z',
  operation: 'install',
  agentId: 'claude-code',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '~/.claude/skills/deploy',
  targetExisted: false,
  phase: 'before',
  layout: 'tree',
  status: 'absent',
  fileCount: 1,
  totalBytes: 12,
})

const scan: ScanResult = {
  generation: 7,
  startedAt: '2026-11-23T09:00:00.000Z',
  completedAt: '2026-11-23T09:00:01.250Z',
  agents: [
    {
      agentId: 'claude-code',
      available: true,
      kinds: { skill: 'ok', plugin: 'ok', mcp: 'ok' },
      counts: { skill: 2, plugin: 1, mcp: 0 },
    },
  ],
  resources: [],
  installations: [
    {
      agentId: 'claude-code',
      sourceId: 'skills-native',
      role: 'native',
      kind: 'skill',
      name: 'deploy',
      resourcePath: '~/.claude/skills/deploy',
      resolvedPath: '.claude/skills/deploy',
      status: 'managed',
      managed: { installedAt: '2026-11-22T10:00:00.000Z', origin: '/tmp/deploy' },
    },
    {
      agentId: 'claude-code',
      sourceId: 'skills-native',
      role: 'native',
      kind: 'skill',
      name: 'review',
      resourcePath: '~/.claude/skills/review',
      resolvedPath: '.claude/skills/review',
      status: 'detected',
    },
    {
      agentId: 'claude-code',
      sourceId: 'skills-native',
      role: 'native',
      kind: 'skill',
      name: 'broken',
      resourcePath: '~/.claude/skills/broken',
      resolvedPath: '.claude/skills/broken',
      status: 'broken',
      problem: {
        code: 'parse-error',
        severity: 'resource-broken',
        path: '~/.claude/skills/broken/SKILL.md',
        message: 'the frontmatter did not parse',
      },
    },
  ],
  problems: [],
  counters: {
    filesRead: 4,
    sourcesRead: 1,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 3,
    shadowed: 0,
  },
}

const state = (overrides: Partial<AppState> = {}): AppState => ({
  revision: 3,
  appVersion: '1.2.3',
  setupCompleted: true,
  settings: { theme: 'dark', agentSelection: ['claude-code'] },
  availability: availabilityOf(scan),
  adapters: [claudeCodeDescriptor],
  scan,
  lastScanOutcome: { kind: 'ok', generation: scan.generation },
  backups: [usableBackup('bkp_ok'), { id: 'bkp_unreadable', usable: false }],
  backupsPruned: 0,
  recoveries: [],
  ...overrides,
})

const failedJournal: JournalRecord = {
  id: 'jrn_failed',
  operation: 'remove',
  agentId: 'claude-code',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '.claude/skills/deploy',
  readers: [],
  state: 'unresolved',
  createdAt: '2026-11-23T08:00:00.000Z',
  updatedAt: '2026-11-23T08:00:02.000Z',
  failure: { step: 'rollback', code: 'internal', message: 'the rename did not settle' },
}

const inputOf = (home: FixtureHome, logFile: string, overrides: Partial<SnapshotInput> = {}): SnapshotInput => ({
  appVersion: '1.2.3',
  host: {
    electron: '45.3.3',
    chromium: '156.0.8078.80',
    node: '24.22.2',
    macOS: '26.1',
    arch: 'arm64',
    locale: 'en-US',
    isPackaged: true,
  },
  state: state(),
  home: home.home,
  logFile,
  sessionId: 'ses_snapshot',
  journalFailures: [failedJournal],
  quarantinedPaths: [home.home.resolve('.quarantine/index-corrupt.sqlite')],
  ...overrides,
})

afterEach(() => {
  resetScrubSet()
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
  for (const home of homes.splice(0)) home.dispose()
})

describe('Copy diagnostics', () => {
  it('writes the fixed sections with the state, scan, writes and storage facts', () => {
    const home = fixtureHome()
    const directory = logDirectory()
    const logFile = join(directory, 'main.log')
    const sink = createLogSink({ file: logFile, sessionId: 'ses_snapshot' })
    sink.start({
      appVersion: '1.2.3',
      electron: '45.3.3',
      chromium: '156.0.8078.80',
      node: '24.22.2',
      macOS: '26.1',
      arch: 'arm64',
      locale: 'en-US',
      isPackaged: true,
    })

    const text = renderDiagnosticsSnapshot(inputOf(home, logFile))

    expect(text).toContain('App version: 1.2.3')
    expect(text).toContain('Electron: 45.3.3')
    expect(text).toContain('Theme: dark')
    expect(text).toContain('Setup completed: yes')
    expect(text).toContain('Selected agents: Claude Code')
    expect(text).toContain('Log: <outside-home> log')
    expect(text).toContain('Session: ses_snapshot')

    expect(text).toContain('Claude Code: available; skills 2, plugins 1, MCP servers 0')
    expect(text).toContain('Counts: skills 2, plugins 1, MCP servers 0')
    expect(text).toContain('Installation statuses: Detected 1, Managed 1, Drifted 0, Broken 1')

    expect(text).toContain('Generation: 7')
    expect(text).toContain('Duration: 1250 ms')
    expect(text).toContain('Problems: 0')

    expect(text).toContain('jrn_failed remove claude-code step=rollback created=2026-11-23T08:00:00.000Z')
    expect(text).toContain('~/.quarantine/index-corrupt.sqlite')
    expect(text).toContain('Unusable backups: bkp_unreadable')
    expect(text).toContain('session-start')
    expect(text).toContain('Log tail')
  })

  it('keeps the sections in the document’s order', () => {
    const home = fixtureHome()
    const logFile = join(logDirectory(), 'main.log')
    writeFileSync(logFile, '{"v":1,"event":"session-start"}\n')

    const text = renderDiagnosticsSnapshot(inputOf(home, logFile))
    const order = ['Header', 'State', 'Last scan', 'Writes', 'Storage', 'Log tail'].map((heading) =>
      text.indexOf(`\n${heading}\n`),
    )

    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((left, right) => left - right)).toEqual(order)
  })

  it('carries no registered secret into the tail', () => {
    const home = fixtureHome()
    const logFile = join(logDirectory(), 'main.log')
    const secret = 'sk-live-9f2f8c1d'
    registerMaskedLiteral(secret)

    const sink = createLogSink({ file: logFile, sessionId: 'ses_secret' })
    sink.emit('handler-error', {
      channel: 'app:state',
      code: 'internal',
      message: `failed while reading ${secret}`,
      stack: `Error: ${secret}\n    at read (/tmp/${secret})`,
    })

    const text = renderDiagnosticsSnapshot(inputOf(home, logFile))

    expect(text).not.toContain(secret)
    expect(text).toContain('[redacted]')
  })

  it('drops a torn last line rather than carrying it to the clipboard', () => {
    const home = fixtureHome()
    const logFile = join(logDirectory(), 'main.log')
    writeFileSync(logFile, '{"v":1,"event":"session-start"}\n{"v":1,"event":"scan-')

    const text = renderDiagnosticsSnapshot(inputOf(home, logFile))

    expect(text).toContain('"event":"session-start"')
    expect(text).not.toContain('"event":"scan-')
  })

  it('trims the oldest tail lines to stay under 512 KB and keeps the newest', () => {
    const home = fixtureHome()
    const logFile = join(logDirectory(), 'main.log')

    // 500 lines of 2 KB pads exceed the ceiling, so the trim is exercised
    // rather than the line count.
    const wide = Array.from({ length: 500 }, (_, index) =>
      JSON.stringify({ v: 1, event: 'scan-problem', index, pad: 'x'.repeat(2000) }),
    )
    writeFileSync(logFile, `${wide.join('\n')}\n`)

    const text = renderDiagnosticsSnapshot(inputOf(home, logFile))

    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(512 * 1024)
    expect(text).toContain('App version: 1.2.3')
    expect(text).toContain('"index":499')
    expect(text).not.toContain('"index":0')
  })

  it('says none rather than leaving a section empty', () => {
    const home = fixtureHome()
    const logFile = join(logDirectory(), 'main.log')

    const text = renderDiagnosticsSnapshot(
      inputOf(home, logFile, {
        state: state({ scan: null, backups: [] }),
        journalFailures: [],
        quarantinedPaths: [],
      }),
    )

    expect(text).toContain('No scan has finished.')
    expect(text).toContain('Writes\n------\n(none)')
    expect(text).toContain('Quarantined: (none)')
    expect(text).toContain('Unusable backups: (none)')
    expect(text).toContain('(no log tail)')
  })
})
