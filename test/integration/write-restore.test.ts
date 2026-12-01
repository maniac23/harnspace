import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { adapters as registry } from '../../src/main/adapters/registry'
import { readIndex } from '../../src/main/db/importer'
import { treeHash } from '../../src/main/scan/tree-hash'
import { backupFilesPath, listBackups, readBackupManifest, verifyBackup } from '../../src/main/write/backup'
import { readJournal } from '../../src/main/write/journal'
import { pathExists, replacedStagePath, STAGE_PREFIX } from '../../src/main/write/paths'
import { planInstall, planRemove, planRestore, type WritePlan } from '../../src/main/write/plan'
import { readersOf } from '../../src/main/write/readers'
import { recoverJournals } from '../../src/main/write/recovery'
import { executeRestore } from '../../src/main/write/restore'
import { RESTORE_OUTCOME_TITLES, restoreOutcomeSentence } from '../../src/renderer/src/derive/write-copy'
import type { ScanResult } from '../../src/shared/scan'
import type { RestoreOutcome } from '../../src/shared/write'
import { createCompositionFixture, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'
/**
 * `write-path.md`'s restore sequence and `backup-format.md`'s three levels of
 * verification. Every path is inside a fixture home; the writable agent under
 * test is OpenCode.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const FLAT = '.config/opencode/skills/changelog.md'
const SKILL = '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n'
const REFERENCE = '# Reference\n'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

const compositionOver = (home: FixtureHome): CompositionFixture => {
  const composition = createCompositionFixture('agent-hub-write-restore-', {
    home,
    now: () => new Date('2026-11-22T12:00:00.000Z'),
  })
  compositions.push(composition)
  return composition
}

const writeSourceSkill = (home: FixtureHome, skill: string = SKILL): void => {
  home.write(`${SOURCE}/SKILL.md`, skill)
  home.write(`${SOURCE}/reference.md`, REFERENCE)
}

const planInstallFor = (home: FixtureHome): WritePlan =>
  planInstall({
    home: home.home,
    agentId: 'opencode',
    sourceId: 'skills-native',
    resourceName: 'deploy',
    sourcePath: home.home.resolve(SOURCE),
    targetPath: home.home.resolve(TARGET),
    targetStatus: 'absent',
  })

const planRemoveFor = (home: FixtureHome, scan: ScanResult | null): WritePlan =>
  planRemove({
    home: home.home,
    agentId: 'opencode',
    sourceId: 'skills-native',
    resourceName: 'deploy',
    targetPath: home.home.resolve(TARGET),
    targetStatus:
      scan?.installations.find(
        (installation) =>
          installation.agentId === 'opencode' && installation.resolvedPath === home.home.resolve(TARGET),
      )?.status ?? 'detected',
    otherReaders: readersOf({
      adapters: registry.map((adapter) => adapter.descriptor),
      home: home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      targetPath: home.home.resolve(TARGET),
    }),
  })

const planRemoveFlat = (home: FixtureHome): WritePlan =>
  planRemove({
    home: home.home,
    agentId: 'opencode',
    sourceId: 'skills-native',
    resourceName: 'changelog',
    targetPath: home.home.resolve(FLAT),
    targetStatus: 'detected',
    otherReaders: [],
  })

const planRestoreFlat = (
  home: FixtureHome,
  composition: CompositionFixture,
  backupId: string,
  targetStatus: 'detected' | 'absent',
): WritePlan => {
  const result = planRestore({
    home: home.home,
    backupsRoot: backupsDirOf(composition),
    backupId,
    targetStatus,
  })
  if (result.kind !== 'plan') throw new Error(`the backup was unusable: ${result.conflicts[0]?.code}`)
  return result.plan
}

const backupsDirOf = (composition: CompositionFixture): string => join(dirname(composition.file), 'backups')
const backupsOf = (composition: CompositionFixture) => listBackups(backupsDirOf(composition))

const backupOf = (composition: CompositionFixture, operation: 'install' | 'remove' | 'restore') => {
  const backup = backupsOf(composition).find((candidate) => candidate.operation === operation)
  if (backup === undefined) throw new Error(`the write retained no ${operation} backup`)
  return backup
}

interface ManagedRow {
  readonly tree_hash: string
  readonly installed_at: string
  readonly origin_kind: string
  readonly origin_path: string
  readonly backup_id: string | null
}

const managedRow = (db: Database): ManagedRow | undefined =>
  db
    .prepare(
      `SELECT tree_hash, installed_at, origin_kind, origin_path, backup_id
         FROM managed_installation
        WHERE agent_id = 'opencode' AND path = ?`,
    )
    .get(TARGET) as ManagedRow | undefined

const installationOf = (scan: ScanResult | null) =>
  scan?.installations.find((installation) => installation.agentId === 'opencode' && installation.name === 'deploy')

const outcomeOf = (plan: WritePlan): RestoreOutcome => {
  if (plan.restore === undefined) throw new Error('a usable restore plan has restore detail')
  return plan.restore.outcome
}

const restorePlanFor = (
  home: FixtureHome,
  composition: CompositionFixture,
  backupId: string,
  scan: ScanResult | null,
) => {
  const result = planRestore({
    home: home.home,
    backupsRoot: backupsDirOf(composition),
    backupId,
    targetStatus:
      scan?.installations.find((installation) => installation.resolvedPath === home.home.resolve(TARGET))?.status ??
      'absent',
  })
  if (result.kind !== 'plan') throw new Error(`the backup was unusable: ${result.conflicts[0]?.code}`)
  return result.plan
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const home of fixtures.splice(0)) home.dispose()
})

describe('restoring a backup', () => {
  it('rebuilds a removed Installation and its original record', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    const installed = await writes.install(planInstallFor(home))
    expect(installed.outcome.state).toBe('committed')
    const record = managedRow(db)
    const installedHash = treeHash(home.home.resolve(TARGET))

    const removed = await writes.remove(planRemoveFor(home, readIndex(db)))
    expect(removed.outcome.state).toBe('committed')
    expect(pathExists(home.home.resolve(TARGET))).toBe(false)
    expect(managedRow(db)).toBeUndefined()

    const removal = backupOf(composition, 'remove')
    expect(removal.previousRecord).toMatchObject({ treeHash: record?.tree_hash })

    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))
    expect(plan.conflicts).toEqual([])
    expect(plan.restore).toMatchObject({
      writesTarget: true,
      outcome: 'managed',
      createdPaths: ['SKILL.md', 'reference.md'],
    })
    expect(outcomeOf(plan)).toBe('managed')
    expect(RESTORE_OUTCOME_TITLES[outcomeOf(plan)]).toBe('Restored as Managed')
    expect(restoreOutcomeSentence(outcomeOf(plan), plan.resourceName, 'OpenCode')).toBe(
      'deploy is Managed for OpenCode again.',
    )

    const restored = await writes.restore(plan)

    expect(restored.outcome.state).toBe('committed')
    expect(treeHash(home.home.resolve(TARGET))).toBe(installedHash)
    // The record is the original identity. Its `backup_id` names the backup the
    // restored record came from, which is the one being restored.
    expect(managedRow(db)).toEqual({ ...record, backup_id: removal.id })
    if (restored.scan === null) throw new Error('a committed restore must be followed by a scan')
    expect(installationOf(restored.scan)?.status).toBe('managed')

    // The restore is reversible: the state it replaced is itself a backup.
    const inverses = backupsOf(composition).filter((backup) => backup.operation === 'restore')
    expect(inverses).toHaveLength(1)
    expect(inverses[0]).toMatchObject({ targetExisted: false })
    expect(restored.pruned).toEqual([])
  })

  it('lists and restores a version-1 tree backup that has no layout marker', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')

    // Version 1 predates `layout`; the backup itself is a tree.
    const manifestPath = join(backupsDirOf(composition), removal.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
    parsed.formatVersion = 1
    delete parsed.layout
    writeFileSync(manifestPath, JSON.stringify(parsed))

    const listed = listBackups(backupsDirOf(composition)).find((backup) => backup.id === removal.id)
    expect(listed).toMatchObject({ operation: 'remove', layout: 'tree', fileCount: 2 })

    const plan = restorePlanFor(home, composition, removal.id, null)
    expect(plan.conflicts).toEqual([])

    const restored = await writes.restore(plan)
    expect(restored.outcome.state).toBe('committed')
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toBe(SKILL)
    expect(readFileSync(home.home.resolve(`${TARGET}/reference.md`), 'utf8')).toBe(REFERENCE)
  })

  it('removes, restores and re-removes a flat skill, then restores its absence', async () => {
    const home = fixtureHome()
    const content = '---\nname: changelog\ndescription: Keep a changelog.\n---\n\n# changelog\n'
    const flatPath = home.write(FLAT, content)
    chmodSync(flatPath, 0o640)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { writes } = composition.open()

    const before = treeHash(flatPath)
    const fileHash = `sha256:${createHash('sha256').update(content).digest('hex')}`

    const removed = await writes.remove(planRemoveFlat(home))
    expect(removed.outcome.state).toBe('committed')
    expect(pathExists(flatPath)).toBe(false)

    const removal = backupsOf(composition).find((backup) => backup.operation === 'remove')
    if (removal === undefined) throw new Error('the remove retained no backup')
    expect(removal).toMatchObject({ layout: 'file', fileCount: 1, totalBytes: Buffer.byteLength(content) })
    expect(lstatSync(backupFilesPath(backupsDirOf(composition), removal.id)).isFile()).toBe(true)

    const plan = planRestoreFlat(home, composition, removal.id, 'absent')
    expect(plan.entries).toEqual([
      {
        path: '',
        type: 'file',
        mode: 0o640,
        size: Buffer.byteLength(content),
        hash: fileHash,
        action: 'create',
      },
    ])
    expect(plan.restore).toMatchObject({ writesTarget: true, outcome: 'detected', createdPaths: [''] })

    const restored = await writes.restore(plan)
    expect(restored.outcome.state).toBe('committed')
    expect(readFileSync(flatPath, 'utf8')).toBe(content)
    expect(statSync(flatPath).mode & 0o7777).toBe(0o640)
    expect(treeHash(flatPath)).toBe(before)

    // The same flat file removes again after the restore.
    const reRemoved = await writes.remove(planRemoveFlat(home))
    expect(reRemoved.outcome.state).toBe('committed')
    expect(pathExists(flatPath)).toBe(false)

    const secondRemoval = backupsOf(composition).find(
      (backup) => backup.operation === 'remove' && backup.id !== removal.id,
    )
    if (secondRemoval === undefined) throw new Error('the second remove retained no backup')
    const secondRestore = await writes.restore(planRestoreFlat(home, composition, secondRemoval.id, 'absent'))
    expect(secondRestore.outcome.state).toBe('committed')
    expect(readFileSync(flatPath, 'utf8')).toBe(content)

    // The second restore's own backup records an absent target. Restoring that
    // backup removes the file: the previous absence is a state worth restoring.
    const absence = backupsOf(composition).find((backup) => backup.operation === 'restore')
    if (absence === undefined) throw new Error('the restore retained no backup of what it replaced')
    expect(absence).toMatchObject({ layout: 'tree', targetExisted: false, fileCount: 0 })

    const undo = planRestoreFlat(home, composition, absence.id, 'detected')
    expect(undo.restore).toMatchObject({ writesTarget: false, outcome: 'removed', deletedPaths: [''] })

    const undone = await writes.restore(undo)
    expect(undone.outcome.state).toBe('committed')
    expect(pathExists(flatPath)).toBe(false)
  })

  it('names the files that drifted and returns a Drifted Installation to Managed', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')

    // Install again so the restore has something to overwrite, then edit it.
    await writes.install(planInstallFor(home))
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Edited by hand.\n---\n')

    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))
    expect(plan.restore?.replacedPaths).toEqual(['SKILL.md'])
    expect(outcomeOf(plan)).toBe('managed')
    expect(plan.warnings).toEqual([
      expect.objectContaining({
        code: 'restore-file-drifted',
        message: expect.stringContaining('SKILL.md'),
      }),
    ])

    const restored = await writes.restore(plan)

    expect(restored.outcome.state).toBe('committed')
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toBe(SKILL)
    if (restored.scan === null) throw new Error('a committed restore must be followed by a scan')
    expect(installationOf(restored.scan)?.status).toBe('managed')

    // Undoing the restore puts the drifted content and its record back.
    const inverse = backupOf(composition, 'restore')
    expect(inverse.previousRecord).toBeDefined()
    const undo = restorePlanFor(home, composition, inverse.id, restored.scan)
    const undone = await writes.restore(undo)

    expect(undone.outcome.state).toBe('committed')
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toContain('Edited by hand')
    if (undone.scan === null) throw new Error('a committed restore must be followed by a scan')
    // A restore rewrites the baseline to the tree it put back, so the undo is
    // reversible in content without leaving the Installation Drifted.
    expect(installationOf(undone.scan)?.status).toBe('managed')
  })

  it('names a target-only path as a deletion, not drift', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    await writes.install(planInstallFor(home))
    home.write(`${TARGET}/notes.local.md`, 'local notes\n')

    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))

    expect(plan.restore?.deletedPaths).toEqual(['notes.local.md'])
    expect(plan.warnings).toContainEqual({
      code: 'restore-deletes-path',
      message: 'the restore removes notes.local.md, which is not in the backup',
    })

    const restored = await writes.restore(plan)

    expect(restored.outcome.state).toBe('committed')
    expect(pathExists(home.home.resolve(`${TARGET}/notes.local.md`))).toBe(false)
  })

  it('restores a Detected tree without inventing a managed record', async () => {
    const home = fixtureHome()
    home.write(`${TARGET}/SKILL.md`, SKILL)
    home.write(`${TARGET}/reference.md`, REFERENCE)
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    // A copy another tool made has no managed record. Removing it captures the
    // tree as a `before` backup, and restoring that writes the files back.
    const removed = await writes.remove(planRemoveFor(home, null))
    expect(removed.outcome.state).toBe('committed')
    const removal = backupOf(composition, 'remove')
    expect(removal).toMatchObject({ phase: 'before', targetExisted: true })
    expect(removal.previousRecord).toBeUndefined()

    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))
    expect(plan.restore).toMatchObject({
      writesTarget: true,
      outcome: 'detected',
    })
    expect(outcomeOf(plan)).toBe('detected')
    expect(RESTORE_OUTCOME_TITLES[outcomeOf(plan)]).toBe('Restored as Detected')
    expect(restoreOutcomeSentence(outcomeOf(plan), plan.resourceName, 'OpenCode')).toContain(
      'deploy is Detected for OpenCode',
    )

    const restored = await writes.restore(plan)

    expect(restored.outcome.state).toBe('committed')
    expect(managedRow(db)).toBeUndefined()
    if (restored.scan === null) throw new Error('a committed restore must be followed by a scan')
    expect(installationOf(restored.scan)?.status).toBe('detected')
  })

  it("restores an install's own backup to Managed after a hand edit", async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    const installBackup = backupOf(composition, 'install')
    expect(installBackup).toMatchObject({ phase: 'after', targetExisted: false, fileCount: 2 })

    // The install's own backup is the last known good state; a hand edit must
    // be named before the restore and undone by it.
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Edited by hand.\n---\n')
    const plan = restorePlanFor(home, composition, installBackup.id, readIndex(db))
    expect(plan.entries.every((entry) => entry.action === 'replace')).toBe(true)
    expect(plan.restore?.replacedPaths).toEqual(['SKILL.md'])
    expect(plan.restore?.unchangedPaths).toEqual(expect.arrayContaining(['reference.md']))
    expect(outcomeOf(plan)).toBe('managed')

    const restored = await writes.restore(plan)

    expect(restored.outcome.state).toBe('committed')
    expect(readFileSync(home.home.resolve(`${TARGET}/SKILL.md`), 'utf8')).toBe(SKILL)
    expect(managedRow(db)?.tree_hash).toBe(installBackup.treeHash)
    if (restored.scan === null) throw new Error('a committed restore must be followed by a scan')
    expect(installationOf(restored.scan)?.status).toBe('managed')
  })

  it('restores a pre-phase absent-target backup by removing the Installation', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    const installBackup = backupOf(composition, 'install')

    // A manifest written before `phase` existed described the absent target,
    // so restoring it is the undo of the create rather than a content restore.
    const manifestPath = join(backupsDirOf(composition), installBackup.id, 'manifest.json')
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
    delete parsed.previousRecord
    writeFileSync(manifestPath, JSON.stringify({ ...parsed, phase: 'before' }))

    const plan = restorePlanFor(home, composition, installBackup.id, readIndex(db))
    expect(plan.entries.every((entry) => entry.action === 'delete')).toBe(true)
    expect(outcomeOf(plan)).toBe('removed')
    expect(RESTORE_OUTCOME_TITLES[outcomeOf(plan)]).toBe('Restored the previous absent state')
    expect(restoreOutcomeSentence(outcomeOf(plan), plan.resourceName, 'OpenCode')).toBe(
      'The deploy Installation was removed for OpenCode.',
    )

    const restored = await writes.restore(plan)

    expect(restored.outcome.state).toBe('committed')
    expect(pathExists(home.home.resolve(TARGET))).toBe(false)
    expect(managedRow(db)).toBeUndefined()
    if (restored.scan === null) throw new Error('a committed restore must be followed by a scan')
    expect(installationOf(restored.scan)).toBeUndefined()
  })

  it('restores a symlinked Installation as the link, naming the target root', async () => {
    const home = fixtureHome()
    const neutral = '.agents/skills/deploy'
    home.write(`${neutral}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    const targetPath = home.home.resolve(TARGET)
    mkdirSync(dirname(targetPath), { recursive: true })
    symlinkSync(home.home.resolve(neutral), targetPath)

    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    expect(removal.entries).toEqual([
      { path: '', type: 'symlink', mode: expect.any(Number), symlinkTarget: home.home.resolve(neutral) },
    ])

    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))
    expect(plan.restore?.createdPaths).toEqual([''])
    expect(outcomeOf(plan)).toBe('detected')
    expect(plan.warnings).toContainEqual(
      expect.objectContaining({
        code: 'restore-recreates-path',
        message: expect.stringContaining('the target itself'),
      }),
    )

    const restored = await writes.restore(plan)

    expect(restored.outcome.state).toBe('committed')
    expect(lstatSync(targetPath).isSymbolicLink()).toBe(true)
    expect(readFileSync(home.home.resolve(`${neutral}/SKILL.md`), 'utf8')).toContain('name: deploy')
  })

  it('aborts a corrupt backup with the target untouched', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    await writes.install(planInstallFor(home))

    const targetHash = treeHash(home.home.resolve(TARGET))
    const backupsBefore = backupsOf(composition).length

    // Same length, different bytes: the manifest's file hash is the only thing
    // that can notice, so this is level three.
    const file = join(backupsDirOf(composition), removal.id, 'files', 'SKILL.md')
    writeFileSync(file, readFileSync(file, 'utf8').replace('Ship a release.', 'Ship a BREACH!'))

    const result = planRestore({
      home: home.home,
      backupsRoot: backupsDirOf(composition),
      backupId: removal.id,
      targetStatus: 'managed',
    })

    // The manifest still parses, so the backup has an identity and the preview
    // can name the conflict; the plan carries no entries and no execute step.
    expect(result.kind).toBe('plan')
    if (result.kind !== 'plan') return
    expect(result.plan.conflicts.map((conflict) => conflict.code)).toEqual(['backup-corrupt'])
    expect(result.plan.entries).toEqual([])
    expect(treeHash(home.home.resolve(TARGET))).toBe(targetHash)
    expect(backupsOf(composition)).toHaveLength(backupsBefore)
  })

  it('re-verifies before execution, so a backup corrupted after planning touches nothing', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    await writes.install(planInstallFor(home))

    const targetHash = treeHash(home.home.resolve(TARGET))
    const backupsBefore = backupsOf(composition).length
    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))

    const file = join(backupsDirOf(composition), removal.id, 'files', 'SKILL.md')
    writeFileSync(file, readFileSync(file, 'utf8').replace('Ship a release.', 'Ship a BREACH!'))

    expect(() =>
      executeRestore({
        db,
        home: home.home,
        backupsRoot: backupsDirOf(composition),
        plan,
        abort: { freezeAt: () => {} },
      }),
    ).toThrow('the plan is blocked: backup-corrupt')

    expect(treeHash(home.home.resolve(TARGET))).toBe(targetHash)
    expect(backupsOf(composition)).toHaveLength(backupsBefore)
    expect(db.prepare('SELECT COUNT(*) AS count FROM journal WHERE operation = ?').get('restore')).toEqual({ count: 0 })
  })

  it('refuses a backup written by a newer format, leaving the target untouched', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    await writes.install(planInstallFor(home))

    const targetHash = treeHash(home.home.resolve(TARGET))
    const manifestPath = join(backupsDirOf(composition), removal.id, 'manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
    writeFileSync(manifestPath, JSON.stringify({ ...manifest, formatVersion: 99 }))

    expect(verifyBackup(backupsDirOf(composition), removal.id)).toMatchObject({
      isUsable: false,
      problem: 'format-unknown',
    })
    expect(readBackupManifest(backupsDirOf(composition), removal.id)).toBeNull()

    const result = planRestore({
      home: home.home,
      backupsRoot: backupsDirOf(composition),
      backupId: removal.id,
      targetStatus: 'managed',
    })

    expect(result.kind).toBe('unusable')
    if (result.kind !== 'unusable') return
    expect(result.conflicts.map((conflict) => conflict.code)).toEqual(['backup-unknown-format'])
    expect(treeHash(home.home.resolve(TARGET))).toBe(targetHash)
  })

  it('aborts before the backup when the restore volume has no room', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    await writes.install(planInstallFor(home))

    const targetHash = treeHash(home.home.resolve(TARGET))
    const backupsBefore = backupsOf(composition).length
    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))

    const outcome = executeRestore({
      db,
      home: home.home,
      backupsRoot: backupsDirOf(composition),
      plan,
      abort: { freezeAt: () => {} },
      availableBytes: () => 0,
    })

    expect(outcome.state).toBe('failed')
    expect(readJournal(db, outcome.journalId)?.failure?.code).toBe('insufficient-space')
    expect(treeHash(home.home.resolve(TARGET))).toBe(targetHash)
    expect(backupsOf(composition)).toHaveLength(backupsBefore)
  })

  it('rolls back a restore whose rename landed before the journal said swapped', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    await writes.install(planInstallFor(home))
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Edited by hand.\n---\n')

    const before = treeHash(home.home.resolve(TARGET))
    const plan = restorePlanFor(home, composition, removal.id, readIndex(db))

    let journalId = ''
    expect(() =>
      executeRestore({
        db,
        home: home.home,
        backupsRoot: backupsDirOf(composition),
        plan,
        abort: {
          freezeAt: (state, id) => {
            if (state !== 'staged') return
            journalId = id
            const target = home.home.resolve(TARGET)
            const stage = join(dirname(target), `${STAGE_PREFIX}${id}`)
            renameSync(target, replacedStagePath(stage))
            renameSync(stage, target)
            throw new Error('crash after rename')
          },
        },
      }),
    ).toThrow('crash after rename')

    expect(readJournal(db, journalId)?.state).toBe('staged')
    expect(treeHash(home.home.resolve(TARGET))).toBe(removal.treeHash)

    recoverJournals({ db, home: home.home, backupsRoot: backupsDirOf(composition) })

    expect(readJournal(db, journalId)?.state).toBe('failed')
    expect(treeHash(home.home.resolve(TARGET))).toBe(before)
    const parent = dirname(home.home.resolve(TARGET))
    expect(readdirSync(parent).filter((name) => name.startsWith('.agent-hub-'))).toEqual([])
    expect(existsSync(home.home.resolve(TARGET))).toBe(true)
  })

  it('runs from the headless harness and prints what it recreated and kept', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const dataDir = join(home.root, 'harness-data')
    const composition = createCompositionFixture('agent-hub-write-restore-', {
      home,
      dataDir,
      now: () => new Date('2026-11-22T12:00:00.000Z'),
    })
    compositions.push(composition)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    await writes.remove(planRemoveFor(home, readIndex(db)))
    const removal = backupOf(composition, 'remove')
    composition.dispose()

    const child = spawnSync(
      join(process.cwd(), 'node_modules', '.bin', 'tsx'),
      [
        join(process.cwd(), 'scripts', 'write-restore.ts'),
        '--backup',
        removal.id,
        '--home',
        home.root,
        '--data',
        dataDir,
      ],
      { encoding: 'utf8' },
    )

    expect(child.status, `${child.stdout}\n${child.stderr}`).toBe(0)
    const output = JSON.parse(child.stdout) as {
      status: string
      target: string
      created: string[]
      replaced: string[]
      deleted: string[]
      unchanged: string[]
      journal: { state: string } | null
      backups: { operation: string }[]
      pruned: string[]
      installation: { status: string } | null
    }

    expect(output.status).toBe('committed')
    expect(output.target).toBe(`~/${TARGET}`)
    expect(output.created).toEqual(['SKILL.md', 'reference.md'])
    expect(output.replaced).toEqual([])
    expect(output.deleted).toEqual([])
    expect(output.unchanged).toEqual([])
    expect(output.journal?.state).toBe('committed')
    expect(output.backups.map((backup) => backup.operation)).toContain('restore')
    expect(output.pruned).toEqual([])
    expect(output.installation?.status).toBe('managed')
    expect(readFileSync(join(home.home.resolve(TARGET), 'SKILL.md'), 'utf8')).toBe(SKILL)
  })
})
