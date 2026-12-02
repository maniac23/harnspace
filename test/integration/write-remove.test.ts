import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { adapters as registry } from '../../src/main/adapters/registry'
import { readIndex } from '../../src/main/db/importer'
import { treeHash } from '../../src/main/scan/tree-hash'
import { backupFilesPath, listBackups, readBackupManifest, rollbackFromBackup } from '../../src/main/write/backup'
import { executeRemove } from '../../src/main/write/remove'
import { readJournal } from '../../src/main/write/journal'
import { WriteInProgressError } from '../../src/main/write/mutex'
import { pathExists } from '../../src/main/write/paths'
import { planInstall, planRemove, type WritePlan } from '../../src/main/write/plan'
import { readersOf } from '../../src/main/write/readers'
import type { AgentId } from '../../src/shared/agents'
import type { ScanResult } from '../../src/shared/scan'
import { createCompositionFixture, type CompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `write-path.md`'s remove sequence, from the plan a preview would show to the
 * scan that makes the result visible. Every path is inside a fixture home; the
 * writable agent under test is OpenCode, and the readers come from a neutral
 * directory several agents resolve to at once.
 */

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const NEUTRAL = '.agents/skills/deploy'

const fixtures: FixtureHome[] = []
const compositions: CompositionFixture[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

const compositionOver = (home: FixtureHome): CompositionFixture => {
  const composition = createCompositionFixture('harnspace-write-remove-', {
    home,
    now: () => new Date('2026-11-22T12:00:00.000Z'),
  })
  compositions.push(composition)
  return composition
}

const writeSourceSkill = (home: FixtureHome): void => {
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')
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

interface RemoveFixture {
  readonly agentId: AgentId
  readonly sourceId: string
  readonly targetPath: string
  readonly targetName: string
}

const planRemoveFor = (home: FixtureHome, scan: ScanResult | null, installation: RemoveFixture): WritePlan => {
  const row = scan?.installations.find(
    (candidate) =>
      candidate.agentId === installation.agentId &&
      candidate.sourceId === installation.sourceId &&
      candidate.resolvedPath === home.home.resolve(installation.targetPath),
  )

  return planRemove({
    home: home.home,
    agentId: installation.agentId,
    sourceId: installation.sourceId,
    resourceName: installation.targetName,
    targetPath: home.home.resolve(installation.targetPath),
    targetStatus: row?.status ?? 'detected',
    otherReaders: readersOf({
      adapters: registry.map((adapter) => adapter.descriptor),
      home: home.home,
      agentId: installation.agentId,
      sourceId: installation.sourceId,
      targetPath: home.home.resolve(installation.targetPath),
    }),
  })
}

const backupsDirOf = (composition: CompositionFixture): string => join(dirname(composition.file), 'backups')

const backupsOf = (composition: CompositionFixture) => listBackups(backupsDirOf(composition))

const managedCount = (db: Database): unknown => db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()

const newestBackup = (composition: CompositionFixture) => {
  const [backup] = backupsOf(composition)
  if (backup === undefined) throw new Error('the write retained no backup')
  return backup
}

const installationsOf = (scan: ScanResult | null) => scan?.installations ?? []

const artefacts = (home: FixtureHome, parent: string): string[] => {
  const directory = home.home.resolve(parent)
  if (!existsSync(directory)) return []
  return readdirSync(directory).filter((name) => name.startsWith('.harnspace-'))
}

afterEach(() => {
  for (const composition of compositions.splice(0)) composition.dispose()
  for (const home of fixtures.splice(0)) home.dispose()
})

describe('removing a skill from OpenCode', () => {
  it('removes a Managed Installation, deletes its record, keeps the backup and runs the scan', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    const installed = await writes.install(planInstallFor(home))
    expect(installed.outcome.state).toBe('committed')
    expect(managedCount(db)).toEqual({ count: 1 })

    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'opencode',
      sourceId: 'skills-native',
      targetPath: TARGET,
      targetName: 'deploy',
    })
    expect(plan.conflicts).toEqual([])
    expect(plan.expectedTargetHash).toBe(treeHash(home.home.resolve(TARGET)))
    expect(plan.otherReaders).toEqual([])

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('committed')
    expect(readJournal(db, removed.outcome.journalId)).toMatchObject({ state: 'committed', readers: [] })
    // A reader list is diagnostic, so a damaged value must not stop the launch
    // that reconciles the journal; it reads as "no readers recorded".
    db.prepare('UPDATE journal SET readers = ? WHERE id = ?').run('not json', removed.outcome.journalId)
    expect(readJournal(db, removed.outcome.journalId)?.readers).toEqual([])
    // Rows written before availability existed came from scan installations,
    // which only listed agents whose root existed.
    db.prepare('UPDATE journal SET readers = ? WHERE id = ?').run(
      JSON.stringify([{ agentId: 'cursor', sourceId: 'skills-compat-agents' }]),
      removed.outcome.journalId,
    )
    expect(readJournal(db, removed.outcome.journalId)?.readers).toEqual([
      { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
    ])
    expect(pathExists(home.home.resolve(TARGET))).toBe(false)
    expect(managedCount(db)).toEqual({ count: 0 })
    expect(artefacts(home, '.config/opencode/skills')).toEqual([])

    if (removed.scan === null) throw new Error('a committed remove must be followed by a scan')
    expect(
      installationsOf(removed.scan).filter(
        (candidate) => candidate.agentId === 'opencode' && candidate.sourceId === 'skills-native',
      ),
    ).toEqual([])

    const backups = backupsOf(composition)
    const removal = backups.find((backup) => backup.operation === 'remove')
    expect(backups).toHaveLength(2)
    expect(removal).toMatchObject({
      operation: 'remove',
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: TARGET,
      targetExisted: true,
      fileCount: 2,
    })
  })

  it('removes a Detected Installation on the same terms, with a backup that restores it', async () => {
    const home = fixtureHome()
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Not ours.\n---\n')
    home.write(`${TARGET}/reference.md`, '# Reference\n')
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    const before = treeHash(home.home.resolve(TARGET))
    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'opencode',
      sourceId: 'skills-native',
      targetPath: TARGET,
      targetName: 'deploy',
    })
    expect(plan.targetStatus).toBe('detected')
    expect(managedCount(db)).toEqual({ count: 0 })

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('committed')
    expect(pathExists(home.home.resolve(TARGET))).toBe(false)
    expect(managedCount(db)).toEqual({ count: 0 })
    if (removed.scan === null) throw new Error('a committed remove must be followed by a scan')
    expect(installationsOf(removed.scan).map((candidate) => candidate.resolvedPath)).not.toContain(
      home.home.resolve(TARGET),
    )

    const backups = backupsOf(composition)
    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatchObject({ operation: 'remove', targetExisted: true, fileCount: 2 })
    expect(readBackupManifest(backupsDirOf(composition), newestBackup(composition).id)).not.toBeNull()

    rollbackFromBackup({
      backupsRoot: backupsDirOf(composition),
      id: newestBackup(composition).id,
      targetPath: home.home.resolve(TARGET),
    })
    expect(treeHash(home.home.resolve(TARGET))).toBe(before)
    expect(managedCount(db)).toEqual({ count: 0 })
  })

  it('removes a flat OpenCode skill and backs up that one file', async () => {
    const home = fixtureHome()
    const flat = '.config/opencode/skills/changelog.md'
    const content = '---\nname: changelog\ndescription: Keep a changelog.\n---\n\n# changelog\n'
    const flatPath = home.write(flat, content)
    chmodSync(flatPath, 0o640)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    const before = treeHash(flatPath)
    const fileHash = `sha256:${createHash('sha256').update(content).digest('hex')}`
    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'opencode',
      sourceId: 'skills-native',
      targetPath: flat,
      targetName: 'changelog',
    })
    expect(plan.conflicts).toEqual([])
    expect(plan.entries).toEqual([
      {
        path: '',
        type: 'file',
        mode: 0o640,
        size: Buffer.byteLength(content),
        hash: fileHash,
        action: 'delete',
      },
    ])
    expect(plan.fileCount).toBe(1)
    expect(plan.totalBytes).toBe(Buffer.byteLength(content))

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('committed')
    expect(pathExists(flatPath)).toBe(false)
    expect(artefacts(home, '.config/opencode/skills')).toEqual([])
    if (removed.scan === null) throw new Error('a committed remove must be followed by a scan')
    expect(
      installationsOf(removed.scan).filter(
        (candidate) => candidate.agentId === 'opencode' && candidate.sourceId === 'skills-native',
      ),
    ).toEqual([])

    const backups = backupsOf(composition)
    expect(backups).toHaveLength(1)
    const backup = backups[0]
    if (backup === undefined) throw new Error('the flat remove must keep one backup')
    expect(backup).toMatchObject({
      operation: 'remove',
      layout: 'file',
      targetExisted: true,
      fileCount: 1,
      totalBytes: Buffer.byteLength(content),
    })

    // A flat backup's `files/` is the file itself, so it can never read as an
    // empty tree. The manifest carries the bytes' mode and hash.
    const backupsRoot = backupsDirOf(composition)
    const manifest = readBackupManifest(backupsRoot, backup.id)
    expect(manifest?.layout).toBe('file')
    expect(manifest?.entries).toEqual([
      { path: '', type: 'file', mode: 0o640, size: Buffer.byteLength(content), hash: fileHash },
    ])
    expect(lstatSync(backupFilesPath(backupsRoot, backup.id)).isFile()).toBe(true)

    rollbackFromBackup({ backupsRoot, id: backup.id, targetPath: flatPath })
    expect(readFileSync(flatPath, 'utf8')).toBe(content)
    expect(statSync(flatPath).mode & 0o7777).toBe(0o640)
    expect(treeHash(flatPath)).toBe(before)
  })

  it('removes a symlinked skill by deleting the link and leaving its target intact', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    home.write(`${NEUTRAL}/reference.md`, '# Reference\n')

    const linkPath = home.home.resolve('.claude/skills/deploy')
    mkdirSync(dirname(linkPath), { recursive: true })
    symlinkSync(home.home.resolve(NEUTRAL), linkPath)

    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'claude-code',
      sourceId: 'skills-native',
      targetPath: '.claude/skills/deploy',
      targetName: 'deploy',
    })
    expect(plan.conflicts).toEqual([])
    expect(plan.entries).toEqual([
      {
        path: '',
        type: 'symlink',
        mode: expect.any(Number),
        symlinkTarget: home.home.resolve(NEUTRAL),
        action: 'delete',
      },
    ])

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('committed')
    expect(lstatSync(linkPath, { throwIfNoEntry: false })).toBeUndefined()
    expect(readFileSync(home.home.resolve(`${NEUTRAL}/SKILL.md`), 'utf8')).toContain('name: deploy')
    expect(artefacts(home, '.claude/skills')).toEqual([])

    const backups = backupsOf(composition)
    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatchObject({ operation: 'remove', targetExisted: true, fileCount: 0 })
    expect(newestBackup(composition).entries).toEqual([
      { path: '', type: 'symlink', mode: expect.any(Number), symlinkTarget: home.home.resolve(NEUTRAL) },
    ])

    rollbackFromBackup({
      backupsRoot: backupsDirOf(composition),
      id: newestBackup(composition).id,
      targetPath: linkPath,
    })
    expect(lstatSync(linkPath).isSymbolicLink()).toBe(true)
    expect(readFileSync(home.home.resolve(`${NEUTRAL}/SKILL.md`), 'utf8')).toContain('name: deploy')
  })

  it('records every other reader of a neutrally shared path in the journal', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    // Every agent that reads the neutral directory must be available, or its
    // sources are never read and the path has no other reader to record.
    home.write('.codex/.keep', '')
    home.write('.cursor/.keep', '')
    home.write('.copilot/.keep', '')
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'opencode',
      sourceId: 'skills-compat-agents',
      targetPath: NEUTRAL,
      targetName: 'deploy',
    })

    const readers = [
      { agentId: 'codex', sourceId: 'skills-native', availability: 'available' },
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'available' },
      { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
    ]
    expect(plan.otherReaders).toEqual(readers)

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('committed')
    expect(readJournal(db, removed.outcome.journalId)?.readers).toEqual(readers)
    expect(pathExists(home.home.resolve(NEUTRAL))).toBe(false)
    expect(managedCount(db)).toEqual({ count: 0 })
  })

  it('names a reader that reaches the deleted directory through a symlink', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    home.write('.config/opencode/opencode.json', '{}')

    const linkPath = home.home.resolve('.claude/skills/deploy')
    mkdirSync(dirname(linkPath), { recursive: true })
    symlinkSync(home.home.resolve(NEUTRAL), linkPath)

    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'opencode',
      sourceId: 'skills-compat-agents',
      targetPath: NEUTRAL,
      targetName: 'deploy',
    })

    const readers = [
      { agentId: 'claude-code', sourceId: 'skills-native', availability: 'available' },
      // The agents that are not set up still point at the neutral directory:
      // they read it once their own root exists, so they are potential readers.
      { agentId: 'codex', sourceId: 'skills-native', availability: 'potential' },
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'potential' },
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-claude', availability: 'potential' },
      { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'potential' },
      { agentId: 'cursor', sourceId: 'skills-compat-claude', availability: 'potential' },
      // The same agent reads the link through its Claude compatibility source.
      { agentId: 'opencode', sourceId: 'skills-compat-claude', availability: 'available' },
    ]
    expect(plan.otherReaders).toEqual(readers)

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('committed')
    expect(readJournal(db, removed.outcome.journalId)?.readers).toEqual(readers)
    // The link is another agent's copy of the path. The remove deleted the
    // directory it pointed at, never the link itself.
    expect(lstatSync(linkPath).isSymbolicLink()).toBe(true)
  })

  it('deletes every managed record that names the deleted path, not only the removing pair', async () => {
    const home = fixtureHome()
    home.write(`${NEUTRAL}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n')
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)

    const hash = treeHash(home.home.resolve(NEUTRAL))
    if (hash === null) throw new Error('the fixture neutral directory must hash')

    const seeding = composition.open()
    const seed = seeding.db.prepare(`
      INSERT INTO managed_installation
        (agent_id, kind, path, tree_hash, installed_at, origin_kind, origin_path, backup_id)
      VALUES (?, 'skill', ?, ?, '2026-11-21T09:00:00.000Z', 'local-path', '~/.origins/deploy', NULL)
    `)
    seed.run('opencode', NEUTRAL, hash)
    seed.run('codex', NEUTRAL, hash)
    seeding.db.close()

    const { db, writes } = composition.open()
    expect(managedCount(db)).toEqual({ count: 2 })

    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'opencode',
      sourceId: 'skills-compat-agents',
      targetPath: NEUTRAL,
      targetName: 'deploy',
    })
    expect(plan.targetStatus).toBe('managed')

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('committed')
    // The path is gone for Codex too, so its record must not outlive it.
    expect(managedCount(db)).toEqual({ count: 0 })
  })

  it('aborts before the backup when the target volume has no room', () => {
    const home = fixtureHome()
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Not ours.\n---\n')
    const composition = compositionOver(home)
    const { db } = composition.open()

    const plan = planRemove({
      home: home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(TARGET),
      targetStatus: 'detected',
      otherReaders: [],
    })

    const outcome = executeRemove({
      db,
      home: home.home,
      backupsRoot: backupsDirOf(composition),
      plan,
      abort: { freezeAt: () => {} },
      availableBytes: () => 0,
    })

    expect(outcome.state).toBe('failed')
    expect(readJournal(db, outcome.journalId)?.failure?.code).toBe('insufficient-space')
    expect(pathExists(home.home.resolve(TARGET))).toBe(true)
    expect(backupsOf(composition)).toEqual([])
  })

  it('rejects a second remove instead of queueing it', () => {
    const home = fixtureHome()
    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Not ours.\n---\n')
    const composition = compositionOver(home)
    const { db } = composition.open()

    const plan = planRemove({
      home: home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: 'deploy',
      targetPath: home.home.resolve(TARGET),
      targetStatus: 'detected',
      otherReaders: [],
    })

    let rejected: unknown
    const options = {
      db,
      home: home.home,
      backupsRoot: backupsDirOf(composition),
      plan,
    }

    const outcome = executeRemove({
      ...options,
      abort: {
        freezeAt: (state) => {
          if (state !== 'planned') return
          try {
            executeRemove({ ...options, abort: { freezeAt: () => {} } })
          } catch (error) {
            rejected = error
          }
        },
      },
    })

    expect(outcome.state).toBe('committed')
    expect(rejected).toBeInstanceOf(WriteInProgressError)
    expect(pathExists(home.home.resolve(TARGET))).toBe(false)
  })

  it('aborts a target changed after planning, with the target and its record intact', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)
    const { db, writes } = composition.open()

    await writes.install(planInstallFor(home))
    const plan = planRemoveFor(home, readIndex(db), {
      agentId: 'opencode',
      sourceId: 'skills-native',
      targetPath: TARGET,
      targetName: 'deploy',
    })

    home.write(`${TARGET}/SKILL.md`, '---\nname: deploy\ndescription: Edited after planning.\n---\n')

    const removed = await writes.remove(plan)

    expect(removed.outcome.state).toBe('failed')
    expect(readJournal(db, removed.outcome.journalId)?.failure?.code).toBe('source-changed')
    expect(readJournal(db, removed.outcome.journalId)?.readers).toEqual([])
    expect(removed.scan).toBeNull()
    expect(pathExists(home.home.resolve(TARGET))).toBe(true)
    expect(managedCount(db)).toEqual({ count: 1 })
    expect(artefacts(home, '.config/opencode/skills')).toEqual([])
  })

  it('runs from the headless harness and prints the journal, readers and retained backup', async () => {
    const home = fixtureHome()
    writeSourceSkill(home)
    home.write('.config/opencode/opencode.json', '{}')
    const composition = compositionOver(home)

    const installed = await composition.open().writes.install(planInstallFor(home))
    expect(installed.outcome.state).toBe('committed')
    composition.dispose()

    const dataDir = join(home.root, 'harness-data')
    const child = spawnSync(
      join(process.cwd(), 'node_modules', '.bin', 'tsx'),
      [
        join(process.cwd(), 'scripts', 'write-remove.ts'),
        '--agent',
        'opencode',
        '--name',
        'deploy',
        '--home',
        home.root,
        '--data',
        dataDir,
      ],
      { encoding: 'utf8' },
    )

    expect(child.status).toBe(0)
    const output = JSON.parse(child.stdout) as {
      status: string
      target: string
      targetStatus: string
      readers: unknown[]
      journal: { state: string; readers: unknown[] } | null
      backups: { operation: string; targetExisted: boolean }[]
      installation: unknown
    }

    expect(output.status).toBe('committed')
    expect(output.target).toBe(`~/${TARGET}`)
    expect(output.targetStatus).toBe('detected')
    expect(output.readers).toEqual([])
    expect(output.journal?.state).toBe('committed')
    expect(output.journal?.readers).toEqual([])
    expect(output.backups).toHaveLength(1)
    expect(output.backups[0]).toMatchObject({ operation: 'remove', targetExisted: true })
    expect(output.installation).toBeNull()
    expect(pathExists(home.home.resolve(TARGET))).toBe(false)
  })

  it('runs from the headless harness against a flat skill', () => {
    const home = fixtureHome()
    const flat = '.config/opencode/skills/changelog.md'
    home.write(flat, '---\nname: changelog\ndescription: Keep a changelog.\n---\n\n# changelog\n')
    home.write('.config/opencode/opencode.json', '{}')
    const dataDir = join(home.root, 'harness-flat-data')

    const child = spawnSync(
      join(process.cwd(), 'node_modules', '.bin', 'tsx'),
      [
        join(process.cwd(), 'scripts', 'write-remove.ts'),
        '--agent',
        'opencode',
        '--name',
        'changelog',
        '--home',
        home.root,
        '--data',
        dataDir,
      ],
      { encoding: 'utf8' },
    )

    expect(child.status).toBe(0)
    const output = JSON.parse(child.stdout) as {
      status: string
      target: string
      fileCount: number
      backups: { operation: string; targetExisted: boolean; fileCount: number }[]
      installation: unknown
    }

    expect(output.status).toBe('committed')
    expect(output.target).toBe(`~/${flat}`)
    expect(output.fileCount).toBe(1)
    expect(output.backups).toHaveLength(1)
    expect(output.backups[0]).toMatchObject({ operation: 'remove', targetExisted: true, fileCount: 1 })
    expect(output.installation).toBeNull()
    expect(pathExists(home.home.resolve(flat))).toBe(false)
  })

  it('reports a missing target as a blocked plan from the harness, touching nothing', () => {
    const home = fixtureHome()
    home.write('.config/opencode/opencode.json', '{}')
    const dataDir = join(home.root, 'harness-data')

    const child = spawnSync(
      join(process.cwd(), 'node_modules', '.bin', 'tsx'),
      [
        join(process.cwd(), 'scripts', 'write-remove.ts'),
        '--agent',
        'opencode',
        '--name',
        'deploy',
        '--home',
        home.root,
        '--data',
        dataDir,
      ],
      { encoding: 'utf8' },
    )

    expect(child.status).toBe(2)
    const output = JSON.parse(child.stdout) as { status: string; conflicts: { code: string }[] }
    expect(output.status).toBe('blocked')
    expect(output.conflicts.map((conflict) => conflict.code)).toEqual(['target-absent'])
    expect(existsSync(join(dataDir, 'backups'))).toBe(false)
  })
})
