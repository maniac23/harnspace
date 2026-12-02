import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { AGENT_IDS } from '../../src/shared/agents'
import { AppStateSchema, RevealTargetSchema, type AppState } from '../../src/shared/ipc/state'
import type { ScanResult } from '../../src/shared/scan'
import { availabilityOf } from '../support/scan-fixtures'

/** Every kind's count is non-zero somewhere, so a lost field cannot pass. */
const scan: ScanResult = {
  generation: 3,
  startedAt: '2026-11-18T09:00:00.000Z',
  completedAt: '2026-11-18T09:00:01.250Z',
  agents: AGENT_IDS.map((agentId) => ({
    agentId,
    available: agentId !== 'copilot-vscode',
    kinds: { skill: 'ok', plugin: 'empty', mcp: 'unreadable' },
    counts: { skill: 2, plugin: 0, mcp: 1 },
  })),
  resources: [
    {
      agentId: 'codex',
      kind: 'skill',
      sourceId: 'skills-native',
      id: 'deploy',
      name: 'deploy',
      description: 'Ship a release.',
      path: '~/.agents/skills/deploy',
      files: [{ path: '~/.agents/skills/deploy/SKILL.md', size: 320 }],
    },
  ],
  installations: [
    {
      agentId: 'codex',
      sourceId: 'skills-native',
      role: 'native',
      kind: 'skill',
      name: 'deploy',
      resourcePath: '~/.agents/skills/deploy',
      resolvedPath: '/Users/fixture/.agents/skills/deploy',
      status: 'detected',
    },
  ],
  problems: [],
  counters: {
    filesRead: 42,
    sourcesRead: 7,
    sourcesAbsent: 2,
    sourcesUnreadable: 1,
    installationsProduced: 15,
    shadowed: 3,
  },
}

const fixture: AppState = {
  revision: 4,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'dark', agentSelection: ['codex', 'opencode'] },
  availability: availabilityOf(scan),
  adapters: [claudeCodeDescriptor],
  scan,
  lastScanOutcome: { kind: 'ok', generation: 3 },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
}

describe('the wire app state', () => {
  it('parses a state carrying every count the Dashboard derives from', () => {
    const parsed = AppStateSchema.safeParse(fixture)

    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.data.scan?.agents).toHaveLength(AGENT_IDS.length)
    expect(parsed.data.scan?.agents[0]?.counts).toEqual({ skill: 2, plugin: 0, mcp: 1 })
  })

  it('survives structuredClone unchanged, so a push and a fixture are the same value', () => {
    expect(structuredClone(fixture)).toEqual(fixture)
    expect(AppStateSchema.parse(structuredClone(fixture))).toEqual(fixture)
  })

  it('accepts a state before the first scan', () => {
    expect(AppStateSchema.safeParse({ ...fixture, scan: null, lastScanOutcome: null }).success).toBe(true)
  })

  it('names a failed pass with a generation and a closed code', () => {
    const failed = { ...fixture, lastScanOutcome: { kind: 'failed', generation: 4, code: 'scan-failed' } }

    expect(AppStateSchema.safeParse(failed).success).toBe(true)
    expect(
      AppStateSchema.safeParse({
        ...fixture,
        lastScanOutcome: { kind: 'failed', generation: 4, code: 'disk-full' },
      }).success,
    ).toBe(false)
    expect(
      AppStateSchema.safeParse({
        ...fixture,
        lastScanOutcome: { kind: 'failed', generation: 4, code: 'scan-failed', message: '/tmp/secret' },
      }).success,
    ).toBe(false)
  })

  it('rejects an unknown key rather than stripping it', () => {
    expect(AppStateSchema.safeParse({ ...fixture, reticle: true }).success).toBe(false)
    expect(
      AppStateSchema.safeParse({
        ...fixture,
        scan: { ...scan, agents: [{ ...scan.agents[0], status: 'ok' }] },
      }).success,
    ).toBe(false)
  })

  it('carries the registry descriptor a source Reveal needs, even for an absent source', () => {
    const parsed = AppStateSchema.parse(fixture)

    expect(parsed.adapters[0]?.sources[0]).toMatchObject({ id: 'skills-native', path: '~/.claude/skills' })
  })

  it('names the three things a Reveal can point at and refuses a fourth', () => {
    const targets = [
      { kind: 'installation', agentId: 'claude-code', sourceId: 'skills-native', resourceName: 'deploy' },
      { kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' },
      { kind: 'backup', backupId: 'bkp_1' },
    ]

    for (const target of targets) expect(RevealTargetSchema.safeParse(target).success).toBe(true)
    expect(RevealTargetSchema.safeParse({ kind: 'path', path: '/etc/passwd' }).success).toBe(false)
    expect(RevealTargetSchema.safeParse({ kind: 'log', path: '~/Library/Logs/Harnspace/main.log' }).success).toBe(false)
  })

  it('carries no log path in the state', () => {
    // The snapshot's header names the log. The state does not, so there is no
    // field for a Reveal beside it (`diagnostics.md`, Copy diagnostics).
    expect(Object.keys(AppStateSchema.parse(fixture))).not.toContain('logPath')
    expect(AppStateSchema.safeParse({ ...fixture, logPath: '/tmp/main.log' }).success).toBe(false)
  })

  it('rejects a count that is not a whole, non-negative number', () => {
    const bad = { ...scan, counters: { ...scan.counters, filesRead: -1 } }

    expect(AppStateSchema.safeParse({ ...fixture, scan: bad }).success).toBe(false)
  })
})
