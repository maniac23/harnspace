import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { readIndex } from '../../src/main/db/importer'
import { captureBackup, listBackupSummaries } from '../../src/main/write/backup'
import type { WritePlan } from '../../src/main/write/plan'
import type { AppState } from '../../src/shared/ipc/state'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `Settings → Backups`: the list main pushes, the delete that means it, and the
 * restore handshake. Restore previews are the write handshake's third caller,
 * so they cross the same registry and execute through the same service as an
 * install (`docs/architecture/ipc.md`).
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const START = Date.parse('2026-11-01T00:00:00.000Z')

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')
  home.write('.config/opencode/opencode.json', '{}')
  fixtures.push(home)
  return home
}

interface Harness {
  readonly composition: CompositionFixture
  readonly db: Database
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
  readonly pushes: AppState[]
  readonly backupsRoot: string
}

const harnessFor = (home: FixtureHome): Harness => {
  const pushes: AppState[] = []
  const composition = createCompositionFixture('agent-hub-backups-screen-', {
    home,
    pickDirectory: async () => home.home.resolve(SOURCE),
    now: () => new Date('2026-11-23T12:00:00.000Z'),
  })
  compositions.push(composition)
  const { db, invoke } = composition.open((state) => pushes.push(state))
  return { composition, db, invoke, pushes, backupsRoot: join(dirname(composition.file), 'backups') }
}

const plannedOf = (outcome: PreviewOutcome) => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

const install = async (harness: Harness): Promise<void> => {
  const reply = await harness.invoke('writes:previewInstall', { agentId: 'opencode' }, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`install preview refused: ${reply.error.code}`)
  const combined = plannedOf(reply.data)
  const executed = await harness.invoke('writes:execute', { planId: combined.planId }, TRUSTED_SENDER)
  if (!executed.ok || executed.data.status !== 'committed') throw new Error('the install did not commit')
}

const remove = async (harness: Harness): Promise<void> => {
  const reply = await harness.invoke(
    'writes:previewRemove',
    { agentId: 'opencode', sourceId: 'skills-native', resourceName: 'deploy' },
    TRUSTED_SENDER,
  )
  if (!reply.ok) throw new Error(`remove preview refused: ${reply.error.code}`)
  const planned = plannedOf(reply.data)
  const executed = await harness.invoke('writes:execute', { planId: planned.planId }, TRUSTED_SENDER)
  if (!executed.ok || executed.data.status !== 'committed') throw new Error('the remove did not commit')
}

const previewRestoreReply = (harness: Harness, backupId: string) =>
  harness.invoke('writes:previewRestore', { backupId }, TRUSTED_SENDER)

const stateOf = async (harness: Harness): Promise<AppState> => {
  const reply = await harness.invoke('app:state', undefined, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`app:state refused: ${reply.error.code}`)
  return reply.data
}

const seedBackup = (home: FixtureHome, backupsRoot: string, target: string, index: number): void => {
  home.write(`${target}/SKILL.md`, `---\nname: seed-${index}\ndescription: Seed ${index}.\n---\n`)
  const plan: WritePlan = {
    kind: 'remove',
    agentId: 'opencode',
    sourceId: 'skills-native',
    resourceName: `seed-${index}`,
    targetPath: home.home.resolve(target),
    targetStatus: 'detected',
    entries: [],
    fileCount: 0,
    totalBytes: 0,
    otherReaders: [],
    conflicts: [],
    warnings: [],
  }
  captureBackup({ backupsRoot, home: home.home, plan, now: () => new Date(START + index * 60_000) })
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the backups list in the app state', () => {
  it('lists operation, resource, agent, time and size, newest first', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    await install(harness)

    const state = await stateOf(harness)

    expect(state.backups).toHaveLength(1)
    expect(state.backups[0]).toMatchObject({
      usable: true,
      operation: 'install',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: '.config/opencode/skills/deploy',
      targetExisted: false,
      status: 'absent',
      fileCount: 0,
      totalBytes: 0,
    })
    const [summary] = state.backups
    if (summary === undefined || !summary.usable) throw new Error('the install left no usable backup')
    expect(summary.createdAt).toBeTypeOf('string')
  })

  it('lists an unreadable or absent manifest as unusable instead of hiding it', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    mkdirSync(join(harness.backupsRoot, 'bkp_BROKEN'), { recursive: true })
    writeFileSync(join(harness.backupsRoot, 'bkp_BROKEN', 'manifest.json'), '{ not json')
    mkdirSync(join(harness.backupsRoot, 'bkp_EMPTY'), { recursive: true })

    const state = await stateOf(harness)
    const byId = new Map(state.backups.map((backup) => [backup.id, backup]))

    expect(byId.get('bkp_BROKEN')).toEqual({ id: 'bkp_BROKEN', usable: false })
    expect(byId.get('bkp_EMPTY')).toEqual({ id: 'bkp_EMPTY', usable: false })
    expect(state.backups.map((backup) => backup.id)).toEqual(['bkp_EMPTY', 'bkp_BROKEN'])
  })
})

describe('deleting a backup', () => {
  it('removes the manifest and files together and pushes a newer state', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    await install(harness)

    const before = await stateOf(harness)
    const id = before.backups[0]?.id
    if (id === undefined) throw new Error('the install left no backup')

    const reply = await harness.invoke('backups:delete', { backupId: id }, TRUSTED_SENDER)

    expect(reply).toEqual({ ok: true, data: null })
    expect(existsSync(join(harness.backupsRoot, id))).toBe(false)
    expect(harness.pushes.at(-1)?.backups).toEqual([])
    expect(harness.pushes.at(-1)?.revision).toBeGreaterThan(before.revision)
  })

  it('answers not-found for a backup that is already gone', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    const reply = await harness.invoke('backups:delete', { backupId: 'bkp_gone' }, TRUSTED_SENDER)

    expect(reply).toEqual({ ok: false, error: { code: 'not-found' } })
  })
})

describe('restoring from the backups list', () => {
  it('previews recreate and drift warnings, then returns the Installation to Managed', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    await install(harness)
    await remove(harness)
    const removal = (await stateOf(harness)).backups.find((backup) => backup.usable && backup.operation === 'remove')
    if (removal === undefined) throw new Error('the remove left no backup')

    // The path is gone, so a restore recreates it.
    const first = await previewRestoreReply(harness, removal.id)
    if (!first.ok) throw new Error(`restore preview refused: ${first.error.code}`)
    const absentPlan = plannedOf(first.data).plan
    expect(absentPlan.warnings.map((warning) => warning.code)).toContain('restore-recreates-path')
    expect(absentPlan.backupId).toBe(removal.id)

    // Put a Managed copy back, change a file, and preview again: the changed
    // file is named as drift rather than replaced silently.
    await install(harness)
    const skillFile = home.home.resolve(`${TARGET}/SKILL.md`)
    writeFileSync(skillFile, readFileSync(skillFile, 'utf8').replace('Ship a release.', 'Ship a BREACH!'))

    const second = await previewRestoreReply(harness, removal.id)
    if (!second.ok) throw new Error(`restore preview refused: ${second.error.code}`)
    const driftedPlan = plannedOf(second.data)
    expect(driftedPlan.plan.warnings.map((warning) => warning.code)).toContain('restore-file-drifted')
    expect(driftedPlan.plan.restore?.driftedFiles).toContain('SKILL.md')

    const executed = await harness.invoke('writes:execute', { planId: driftedPlan.planId }, TRUSTED_SENDER)
    expect(executed).toMatchObject({ ok: true, data: { status: 'committed' } })

    const installation = readIndex(harness.db)?.installations.find(
      (candidate) => candidate.resolvedPath === home.home.resolve(TARGET),
    )
    expect(installation?.status).toBe('managed')
    expect(readFileSync(skillFile, 'utf8')).toContain('Ship a release.')
  })

  it('refuses a backup whose manifest cannot be read', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)
    mkdirSync(join(harness.backupsRoot, 'bkp_BROKEN'), { recursive: true })
    writeFileSync(join(harness.backupsRoot, 'bkp_BROKEN', 'manifest.json'), '{ not json')

    const reply = await previewRestoreReply(harness, 'bkp_BROKEN')

    expect(reply).toEqual({ ok: false, error: { code: 'not-permitted' } })
  })
})

describe('retention through the bridge', () => {
  it('reports the pruned count in the committed outcome', async () => {
    const home = fixtureHome()
    const harness = harnessFor(home)

    for (let index = 0; index < 20; index += 1) {
      seedBackup(home, harness.backupsRoot, `.origins/seed-${index}`, index)
    }
    expect(listBackupSummaries(harness.backupsRoot)).toHaveLength(20)

    const reply = await harness.invoke('writes:previewInstall', { agentId: 'opencode' }, TRUSTED_SENDER)
    if (!reply.ok) throw new Error(`install preview refused: ${reply.error.code}`)
    const planned = plannedOf(reply.data)
    const executed = await harness.invoke('writes:execute', { planId: planned.planId }, TRUSTED_SENDER)

    expect(executed).toMatchObject({ ok: true, data: { status: 'committed', pruned: 1 } })
    expect(harness.pushes.at(-1)?.backupsPruned).toBe(1)
    expect(listBackupSummaries(harness.backupsRoot)).toHaveLength(20)
  })
})
