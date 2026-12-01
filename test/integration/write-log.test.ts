import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
import { captureBackup, listBackups } from '../../src/main/write/backup'
import { insertJournal } from '../../src/main/write/journal'
import type { WritePlan } from '../../src/main/write/plan'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, logEvents, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `diagnostics.md`'s write events at their real call sites: the preview's
 * counts and conflict codes, one step line before each journal action, the
 * terminal outcome with its failure detail, stale-plan reasons, recovery
 * actions and pruned backup ids. None of them carries a path or file content.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const CLOCK = () => new Date('2026-11-22T12:00:00.000Z')

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []
const directories: string[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')
  home.write('.config/opencode/opencode.json', '{}')
  fixtures.push(home)
  return home
}

interface Harness {
  readonly composition: CompositionFixture
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
}

const harnessFor = (home: FixtureHome, options: { readonly now?: () => Date } = {}): Harness => {
  const composition = createCompositionFixture('agent-hub-write-log-', {
    home,
    pickDirectory: async () => home.home.resolve(SOURCE),
    ...(options.now === undefined ? {} : { now: options.now }),
  })
  compositions.push(composition)
  const { invoke } = composition.open()
  return { composition, invoke }
}

const preview = async (harness: Harness): Promise<PreviewOutcome> => {
  const reply = await harness.invoke('writes:previewInstall', { agentId: 'opencode' }, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`preview refused: ${reply.error.code}`)
  return reply.data
}

const plannedOf = (outcome: PreviewOutcome) => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

const execute = async (harness: Harness, planId: string) => harness.invoke('writes:execute', { planId }, TRUSTED_SENDER)

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the write log lines', () => {
  it('records the preview, every journal step and the commit', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home, { now: CLOCK })
    const { planId } = plannedOf(await preview(harness))

    await execute(harness, planId)

    const events = logEvents(harness.composition.logFile)
    const previewed = events.find((event) => event.event === 'write-previewed')
    const steps = events.filter((event) => event.event === 'write-step')
    const committed = events.find((event) => event.event === 'write-committed')

    expect(previewed).toMatchObject({
      level: 'info',
      planId,
      operation: 'install',
      agent: 'opencode',
      source: 'skills-native',
      resourceName: 'deploy',
      fileCount: 2,
      conflicts: [],
    })
    expect(previewed?.bytes).toBeGreaterThan(0)
    expect(steps.map((step) => step.step)).toEqual(['plan', 'backup', 'stage', 'swap', 'verify', 'commit'])
    expect(new Set(steps.map((step) => step.journalId)).size).toBe(1)
    expect(committed).toMatchObject({
      level: 'info',
      journalId: steps[0]?.journalId,
      durationMs: 0,
    })

    // `write-path.md`'s test list: no event carries a plan path or file text.
    const written = readFileSync(harness.composition.logFile, 'utf8')
    expect(written).not.toContain(home.root)
    expect(written).not.toContain(SOURCE)
    expect(written).not.toContain(TARGET)
    expect(written).not.toContain('Ship a release.')
  })

  it('records why a plan is stale, as unknown or expired', async () => {
    let clock = new Date('2026-11-22T12:00:00.000Z')
    const harness = harnessFor(fixtureHome(), { now: () => clock })
    const reused = plannedOf(await preview(harness))
    await execute(harness, reused.planId)
    await execute(harness, reused.planId)

    const expired = plannedOf(await preview(harness))
    clock = new Date('2026-11-22T12:10:00.000Z')
    await execute(harness, expired.planId)

    const stale = logEvents(harness.composition.logFile).filter((event) => event.event === 'plan-stale')
    expect(stale).toEqual([
      expect.objectContaining({ level: 'warn', planId: reused.planId, reason: 'unknown' }),
      expect.objectContaining({ level: 'warn', planId: expired.planId, reason: 'expired' }),
    ])
  })

  it('records a failed write with its step, code and backup', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home, { now: CLOCK })
    const { planId } = plannedOf(await preview(harness))

    // The target appears after the preview, so the swap is refused and the
    // write rolls back from the backup it already captured.
    home.write(`${TARGET}/SKILL.md`, '---\nname: intruder\ndescription: Not the plan.\n---\n')

    const reply = await execute(harness, planId)
    expect(reply).toMatchObject({ ok: true, data: { status: 'failed', step: 'swap' } })

    const failed = logEvents(harness.composition.logFile).find((event) => event.event === 'write-failed')
    expect(failed).toMatchObject({
      level: 'error',
      step: 'swap',
      code: 'target-exists',
    })
    expect(failed?.journalId).toEqual(expect.any(String))
    expect(failed?.backupId).toEqual(expect.any(String))
  })

  it('records one recovery line for an interrupted journal at launch', () => {
    const home = fixtureHome()
    const composition = createCompositionFixture('agent-hub-write-log-', { home, setupCompleted: false })
    compositions.push(composition)

    const opened = openIndexDatabase({ file: composition.file, migrationsFolder: join(process.cwd(), 'drizzle') })
    if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)
    insertJournal(opened.db, {
      id: 'jrn_interrupted',
      operation: 'install',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(TARGET),
      createdAt: '2026-11-22T12:00:00.000Z',
    })
    opened.db.close()

    composition.open()

    const recovery = logEvents(composition.logFile).find((event) => event.event === 'journal-recovery')
    expect(recovery).toMatchObject({
      level: 'info',
      journalId: 'jrn_interrupted',
      from: 'planned',
      to: 'failed',
    })
  })

  it('records each backup pruned at launch', () => {
    const home = fixtureHome()
    const directory = mkdtempSync(join(tmpdir(), 'agent-hub-write-log-data-'))
    directories.push(directory)
    const backupsRoot = join(directory, 'backups')
    const plan: WritePlan = {
      kind: 'remove',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(TARGET),
      targetStatus: 'detected',
      entries: [],
      fileCount: 0,
      totalBytes: 0,
      otherReaders: [],
      conflicts: [],
      warnings: [],
    }

    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Backup.\n---\n')
    for (let index = 0; index < 21; index += 1) {
      captureBackup({
        backupsRoot,
        home: home.home,
        plan,
        now: () => new Date(Date.parse('2026-11-01T00:00:00.000Z') + index * 60_000),
      })
    }
    const oldest = listBackups(backupsRoot).at(-1)

    const composition = createCompositionFixture('agent-hub-write-log-', { home, dataDir: directory })
    compositions.push(composition)
    composition.open()

    const pruned = logEvents(composition.logFile).filter((event) => event.event === 'backup-pruned')
    expect(pruned).toEqual([expect.objectContaining({ level: 'info', backupId: oldest?.id })])
  })
})
