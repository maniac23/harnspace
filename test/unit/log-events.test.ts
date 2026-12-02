import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createLogSink, type LogSink } from '../../src/main/diagnostics/log'

/**
 * `diagnostics.md`'s scan and write events, emitted through the real sink so
 * the typed fields, the documented levels and the 1 KB field cap are asserted
 * together. The catalogue test proves the event set; this one proves the shapes
 * a diagnostic snapshot has to reconstruct the pass and the write from.
 */

const temporary: string[] = []

const fixtureFile = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'harnspace-log-events-'))
  temporary.push(directory)
  return join(directory, 'logs', 'main.log')
}

const records = (file: string): Record<string, unknown>[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>)

/**
 * Never called: the type-checker is the assertion. An event outside the
 * catalogue, or a field whose type does not match its event, must not compile.
 */
const refusedCompositions = (sink: LogSink): void => {
  // @ts-expect-error - the catalogue is closed; this event is not in diagnostics.md
  sink.emit('scan-started', { generation: 1 })
  // @ts-expect-error - scan-cancel carries a number, not a string
  sink.emit('scan-cancel', { generation: '1' })
}

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the scan and write event catalogue', () => {
  it('serialises every new event at its documented level and field shape', () => {
    const file = fixtureFile()
    const sink = createLogSink({ file, sessionId: 'ses_test' })

    sink.emit('scan-source-error', {
      generation: 3,
      agent: 'claude-code',
      source: 'skills-native',
      code: 'source-unreadable',
    })
    sink.emit('scan-problem', {
      code: 'parse-error',
      agent: 'claude-code',
      source: 'skills-native',
      path: '~/.claude/skills/broken/SKILL.md',
    })
    sink.emit('scan-problems-truncated', { omitted: 4 })
    sink.emit('write-previewed', {
      planId: 'plan_1',
      operation: 'install',
      agent: 'opencode',
      source: 'skills-native',
      resourceName: 'deploy',
      fileCount: 2,
      bytes: 512,
      conflicts: ['target-exists'],
    })
    sink.emit('write-step', { journalId: 'jrn_1', step: 'stage' })
    sink.emit('write-committed', { journalId: 'jrn_1', durationMs: 42 })
    sink.emit('write-failed', {
      journalId: 'jrn_2',
      step: 'swap',
      code: 'target-exists',
      backupId: 'bck_1',
    })
    sink.emit('write-unresolved', { journalId: 'jrn_3', backupId: 'bck_2' })
    sink.emit('journal-recovery', { journalId: 'jrn_4', from: 'swapped', to: 'failed' })
    sink.emit('plan-stale', { planId: 'plan_2', reason: 'expired' })
    sink.emit('backup-pruned', { backupId: 'bck_3' })

    const lines = records(file)

    expect(lines.map((line) => [line.event, line.level])).toEqual([
      ['scan-source-error', 'error'],
      ['scan-problem', 'info'],
      ['scan-problems-truncated', 'warn'],
      ['write-previewed', 'info'],
      ['write-step', 'info'],
      ['write-committed', 'info'],
      ['write-failed', 'error'],
      ['write-unresolved', 'error'],
      ['journal-recovery', 'info'],
      ['plan-stale', 'warn'],
      ['backup-pruned', 'info'],
    ])
    expect(lines[0]).toMatchObject({
      generation: 3,
      agent: 'claude-code',
      source: 'skills-native',
      code: 'source-unreadable',
    })
    expect(lines[1]).toMatchObject({
      code: 'parse-error',
      path: '~/.claude/skills/broken/SKILL.md',
    })
    expect(lines[2]).toMatchObject({ omitted: 4 })
    expect(lines[3]).toMatchObject({
      planId: 'plan_1',
      operation: 'install',
      fileCount: 2,
      bytes: 512,
      conflicts: ['target-exists'],
    })
    expect(lines[4]).toMatchObject({ journalId: 'jrn_1', step: 'stage' })
    expect(lines[5]).toMatchObject({ journalId: 'jrn_1', durationMs: 42 })
    expect(lines[6]).toMatchObject({ journalId: 'jrn_2', step: 'swap', code: 'target-exists', backupId: 'bck_1' })
    expect(lines[7]).toMatchObject({ journalId: 'jrn_3', backupId: 'bck_2' })
    expect(lines[8]).toMatchObject({ journalId: 'jrn_4', from: 'swapped', to: 'failed' })
    expect(lines[9]).toMatchObject({ planId: 'plan_2', reason: 'expired' })
    expect(lines[10]).toMatchObject({ backupId: 'bck_3' })
  })

  it('caps an over-long event field and marks the line truncated', () => {
    const file = fixtureFile()
    const sink = createLogSink({ file, sessionId: 'ses_test' })

    sink.emit('write-previewed', {
      planId: 'plan_1',
      operation: 'install',
      agent: 'opencode',
      source: 'skills-native',
      resourceName: 'x'.repeat(2_000),
      fileCount: 1,
      bytes: 1,
      conflicts: [],
    })

    const [line] = records(file)
    expect(line?.resourceName).toHaveLength(1_024)
    expect(line).toMatchObject({ truncated: true })
  })

  it('caps a scan problem path and marks the line truncated', () => {
    const file = fixtureFile()
    const sink = createLogSink({ file, sessionId: 'ses_test' })

    sink.emit('scan-problem', {
      code: 'parse-error',
      agent: 'claude-code',
      source: 'skills-native',
      path: `~/${'x'.repeat(2_000)}`,
    })

    const [line] = records(file)
    expect(line?.path).toHaveLength(1_024)
    expect(line).toMatchObject({ truncated: true })
  })

  it('refuses an unknown event and a mismatched field at compile time', () => {
    expect(refusedCompositions).toBeTypeOf('function')
  })
})
