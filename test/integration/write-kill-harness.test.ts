import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
import { listBackups } from '../../src/main/write/backup'
import { treeHash } from '../../src/main/scan/tree-hash'
import { executeInstall } from '../../src/main/write/install'
import { FREEZE_STATES, readJournal, type FreezeState } from '../../src/main/write/journal'
import { WriteInProgressError } from '../../src/main/write/mutex'
import { planInstall, planRemove } from '../../src/main/write/plan'
import { recoverJournals } from '../../src/main/write/recovery'
import { executeRemove } from '../../src/main/write/remove'
import { createCompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * The kill matrix (`write-path.md`, R5). A child process runs one real write
 * with `HARNSPACE_ABORT_AT` naming a journal state; the abort hook writes a
 * marker and stops the process, and the test kills it with `SIGKILL`. What is
 * on disk is then asserted twice: once as the kill left it, and once after the
 * launch recovery the app runs before its first scan.
 *
 * Every path is inside a fixture home. The child gets `HARNSPACE_HOME`, and
 * `paths.ts` refuses to fall back to the real home under test.
 */

const TSX = join(process.cwd(), 'node_modules', '.bin', 'tsx')
const CHILD = join(process.cwd(), 'test', 'support', 'write-child.ts')
const MIGRATIONS = join(process.cwd(), 'drizzle')

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const RESOURCE = 'deploy'
const FLAT_TARGET = '.config/opencode/skills/changelog.md'
const FLAT_RESOURCE = 'changelog'

/** The install states where the rename has happened, so the new tree is on disk. */
const INSTALL_TARGET_PRESENT = new Set<FreezeState>(['swapped', 'verified', 'committed'])

/** A remove has no `staged` state: the target itself is renamed aside. */
const REMOVE_STATES = [
  'planned',
  'backed-up',
  'swapped',
  'verified',
  'committed',
] as const satisfies readonly FreezeState[]

/** Before the rename a remove's old tree is still at the target. */
const REMOVE_TARGET_PRESENT = new Set<FreezeState>(['planned', 'backed-up'])

/** A restore of an absent pre-state writes the file at the second rename. */
const RESTORE_TARGET_PRESENT = new Set<FreezeState>(['swapped', 'verified', 'committed'])

const fixtures: { readonly home: FixtureHome; readonly dataDir: string }[] = []
const children: ChildProcess[] = []

interface KillFixture {
  readonly home: FixtureHome
  readonly dataDir: string
  readonly target: string
}

const writeSourceSkill = (home: FixtureHome): void => {
  home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
  home.write(`${SOURCE}/reference.md`, '# Reference\n')
  home.write(`${SOURCE}/scripts/run.sh`, '#!/bin/sh\necho deploy\n')
}

const createInstallFixture = (): KillFixture & { readonly sourceHash: string } => {
  const home = createFixtureHome()
  const dataDir = mkdtempSync(join(tmpdir(), 'harnspace-kill-'))
  fixtures.push({ home, dataDir })

  writeSourceSkill(home)
  const sourceHash = treeHash(home.home.resolve(SOURCE))
  if (sourceHash === null) throw new Error('the fixture source must hash')

  return { home, dataDir, target: home.home.resolve(TARGET), sourceHash }
}

const createRemoveFixture = (): KillFixture & { readonly targetHash: string } => {
  const home = createFixtureHome()
  const dataDir = mkdtempSync(join(tmpdir(), 'harnspace-kill-'))
  fixtures.push({ home, dataDir })
  writeSourceSkill(home)
  for (const file of ['SKILL.md', 'reference.md', 'scripts/run.sh']) {
    home.write(`${TARGET}/${file}`, readFileSync(home.home.resolve(`${SOURCE}/${file}`), 'utf8'))
  }

  const targetHash = treeHash(home.home.resolve(TARGET))
  if (targetHash === null) throw new Error('the fixture target must hash')

  const db = openFixtureDb(dataDir)
  try {
    db.prepare(
      `INSERT INTO managed_installation
         (agent_id, kind, path, tree_hash, installed_at, origin_kind, origin_path, backup_id)
       VALUES ('opencode', 'skill', ?, ?, '2026-11-21T09:00:00.000Z', 'local-path', '~/.origins/deploy', 'bkp_seed')`,
    ).run(TARGET, targetHash)
  } finally {
    db.close()
  }

  return { home, dataDir, target: home.home.resolve(TARGET), targetHash }
}

const createFlatRemoveFixture = (): KillFixture & { readonly targetHash: string } => {
  const home = createFixtureHome()
  const dataDir = mkdtempSync(join(tmpdir(), 'harnspace-kill-'))
  fixtures.push({ home, dataDir })
  home.write(FLAT_TARGET, '---\nname: changelog\ndescription: Keep a changelog.\n---\n\n# changelog\n')

  const targetHash = treeHash(home.home.resolve(FLAT_TARGET))
  if (targetHash === null) throw new Error('the flat fixture target must hash')

  const db = openFixtureDb(dataDir)
  try {
    db.prepare(
      `INSERT INTO managed_installation
         (agent_id, kind, path, tree_hash, installed_at, origin_kind, origin_path, backup_id)
       VALUES ('opencode', 'skill', ?, ?, '2026-11-21T09:00:00.000Z', 'local-path', '~/.origins/changelog', 'bkp_seed')`,
    ).run(FLAT_TARGET, targetHash)
  } finally {
    db.close()
  }

  return { home, dataDir, target: home.home.resolve(FLAT_TARGET), targetHash }
}

/**
 * A flat skill that has already been removed, leaving the backup a restore
 * stages from. The remove runs in-process so the fixture reaches the kill at a
 * known, committed state; only the restore under test is child-processed.
 */
const createFlatRestoreFixture = (): KillFixture & {
  readonly targetHash: string
  readonly backupId: string
} => {
  const fixture = createFlatRemoveFixture()
  const db = openFixtureDb(fixture.dataDir)
  try {
    const outcome = executeRemove({
      db,
      home: fixture.home.home,
      backupsRoot: join(fixture.dataDir, 'backups'),
      abort: { freezeAt: () => {} },
      plan: planRemove({
        home: fixture.home.home,
        agentId: 'opencode',
        sourceId: 'skills-native',
        resourceName: FLAT_RESOURCE,
        targetPath: fixture.target,
        targetStatus: 'detected',
        otherReaders: [],
      }),
    })
    if (outcome.state !== 'committed') throw new Error('the fixture remove must commit')
  } finally {
    db.close()
  }

  const backup = listBackups(join(fixture.dataDir, 'backups')).find((candidate) => candidate.operation === 'remove')
  if (backup === undefined) throw new Error('the fixture remove must keep a backup')

  return { ...fixture, backupId: backup.id }
}

const openFixtureDb = (dataDir: string): Database => {
  const opened = openIndexDatabase({ file: join(dataDir, 'index.sqlite'), migrationsFolder: MIGRATIONS })
  if (opened.kind !== 'ready') throw new Error(`the fixture index did not open: ${opened.kind}`)
  return opened.db
}

const spawnWrite = (
  fixture: KillFixture,
  mode: 'install' | 'remove' | 'restore',
  state: FreezeState,
  target = TARGET,
  resource = RESOURCE,
  backup?: string,
): { child: ChildProcess; marker: string; stderr: () => string } => {
  const marker = join(fixture.dataDir, `marker-${mode}-${state}.json`)
  const child = spawn(TSX, [CHILD], {
    env: {
      ...process.env,
      HARNSPACE_HOME: fixture.home.root,
      HARNSPACE_DATA_DIR: fixture.dataDir,
      HARNSPACE_CHILD_MODE: mode,
      HARNSPACE_SOURCE: SOURCE,
      HARNSPACE_TARGET: target,
      HARNSPACE_RESOURCE: resource,
      ...(backup === undefined ? {} : { HARNSPACE_BACKUP: backup }),
      HARNSPACE_ABORT_AT: state,
      HARNSPACE_ABORT_MARKER: marker,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  children.push(child)

  let stderr = ''
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString()
  })

  return { child, marker, stderr: () => stderr }
}

const waitForMarker = async (child: ChildProcess, marker: string, stderr: () => string): Promise<string> => {
  let journalId = ''
  // The marker file appears before its bytes are all written, so a reader can
  // observe an empty or partial file. Retry the parse rather than trusting the
  // first read; the child is frozen once the write completes.
  await vi.waitFor(
    () => {
      if (!existsSync(marker)) throw new Error(`the child has not frozen yet: ${stderr()}`)
      const parsed = JSON.parse(readFileSync(marker, 'utf8')) as { state: FreezeState; journalId: string }
      journalId = parsed.journalId
    },
    { timeout: 20_000, interval: 25 },
  )

  return journalId
}

const killAndWait = async (child: ChildProcess): Promise<void> => {
  child.kill('SIGKILL')
  await once(child, 'exit')
}

const artifacts = (fixture: KillFixture): string[] => {
  const parent = dirname(fixture.target)
  if (!existsSync(parent)) return []
  return readdirSync(parent).filter((name) => name.startsWith('.harnspace-'))
}

const backupCount = (dataDir: string): { readonly complete: number; readonly temporary: number } => {
  const root = join(dataDir, 'backups')
  if (!existsSync(root)) return { complete: 0, temporary: 0 }
  const names = readdirSync(root)
  return {
    complete: names.filter((name) => !name.startsWith('.')).length,
    temporary: names.filter((name) => name.startsWith('.tmp-')).length,
  }
}

afterEach(() => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null) child.kill('SIGKILL')
  }
  for (const fixture of fixtures.splice(0)) {
    fixture.home.dispose()
    rmSync(fixture.dataDir, { recursive: true, force: true })
  }
})

describe('a write killed at every journal state', () => {
  describe('install', () => {
    for (const state of FREEZE_STATES) {
      it(`freezes at ${state} and the next launch reconciles it`, async () => {
        const fixture = createInstallFixture()
        const { child, marker, stderr } = spawnWrite(fixture, 'install', state)
        const journalId = await waitForMarker(child, marker, stderr)
        await killAndWait(child)

        const db = openFixtureDb(fixture.dataDir)
        try {
          // The kill left either the old tree or the complete new one, never a
          // half-written directory, and the journal agrees with what is on disk.
          expect(readJournal(db, journalId)?.state).toBe(state)
          expect(existsSync(fixture.target)).toBe(INSTALL_TARGET_PRESENT.has(state))
          if (INSTALL_TARGET_PRESENT.has(state)) expect(treeHash(fixture.target)).toBe(fixture.sourceHash)

          const results = recoverJournals({
            db,
            home: fixture.home.home,
            backupsRoot: join(fixture.dataDir, 'backups'),
          })

          const reconciled = readJournal(db, journalId)
          if (state === 'verified' || state === 'committed') {
            expect(reconciled?.state).toBe('committed')
            expect(treeHash(fixture.target)).toBe(fixture.sourceHash)
            expect(
              db
                .prepare('SELECT tree_hash FROM managed_installation WHERE agent_id = ? AND path = ?')
                .get('opencode', TARGET),
            ).toEqual({ tree_hash: fixture.sourceHash })
          } else {
            expect(reconciled?.state).toBe('failed')
            expect(existsSync(fixture.target)).toBe(false)
            expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 0 })
          }

          if (state === 'verified') {
            expect(results).toEqual([
              {
                journalId,
                operation: 'install',
                from: 'verified',
                to: 'committed',
                action: 'committed',
              },
            ])
          }
          if (state === 'committed') expect(results).toEqual([])

          expect(artifacts(fixture)).toEqual([])
          // `planned` is frozen before the backup; every later state has one.
          expect(backupCount(fixture.dataDir)).toEqual({
            complete: state === 'planned' ? 0 : 1,
            temporary: 0,
          })
        } finally {
          db.close()
        }
      })
    }
  })

  describe('remove', () => {
    for (const state of REMOVE_STATES) {
      it(`freezes at ${state} and the next launch restores the old tree`, async () => {
        const fixture = createRemoveFixture()
        const { child, marker, stderr } = spawnWrite(fixture, 'remove', state)
        const journalId = await waitForMarker(child, marker, stderr)
        await killAndWait(child)

        const db = openFixtureDb(fixture.dataDir)
        try {
          expect(readJournal(db, journalId)?.state).toBe(state)
          expect(existsSync(fixture.target)).toBe(REMOVE_TARGET_PRESENT.has(state))
          if (REMOVE_TARGET_PRESENT.has(state)) expect(treeHash(fixture.target)).toBe(fixture.targetHash)

          const results = recoverJournals({
            db,
            home: fixture.home.home,
            backupsRoot: join(fixture.dataDir, 'backups'),
          })

          const reconciled = readJournal(db, journalId)
          if (state === 'verified' || state === 'committed') {
            expect(reconciled?.state).toBe('committed')
            expect(existsSync(fixture.target)).toBe(false)
            expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 0 })
          } else {
            expect(reconciled?.state).toBe('failed')
            expect(treeHash(fixture.target)).toBe(fixture.targetHash)
            expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 1 })
          }

          if (state === 'verified') {
            expect(results).toEqual([
              { journalId, operation: 'remove', from: 'verified', to: 'committed', action: 'committed' },
            ])
          }
          if (state === 'committed') expect(results).toEqual([])

          expect(artifacts(fixture)).toEqual([])
          expect(backupCount(fixture.dataDir)).toEqual({
            complete: state === 'planned' ? 0 : 1,
            temporary: 0,
          })
        } finally {
          db.close()
        }
      })
    }
  })

  describe('flat remove', () => {
    for (const state of REMOVE_STATES) {
      it(`freezes at ${state} and the next launch leaves the file or its absence`, async () => {
        const fixture = createFlatRemoveFixture()
        const { child, marker, stderr } = spawnWrite(fixture, 'remove', state, FLAT_TARGET, FLAT_RESOURCE)
        const journalId = await waitForMarker(child, marker, stderr)
        await killAndWait(child)

        const db = openFixtureDb(fixture.dataDir)
        try {
          expect(readJournal(db, journalId)?.state).toBe(state)
          // A file is either whole at the target or gone; a kill can never
          // leave a half-written `.md`.
          expect(existsSync(fixture.target)).toBe(REMOVE_TARGET_PRESENT.has(state))
          if (REMOVE_TARGET_PRESENT.has(state)) expect(treeHash(fixture.target)).toBe(fixture.targetHash)

          const results = recoverJournals({
            db,
            home: fixture.home.home,
            backupsRoot: join(fixture.dataDir, 'backups'),
          })

          const reconciled = readJournal(db, journalId)
          if (state === 'verified' || state === 'committed') {
            expect(reconciled?.state).toBe('committed')
            expect(existsSync(fixture.target)).toBe(false)
          } else {
            expect(reconciled?.state).toBe('failed')
            expect(treeHash(fixture.target)).toBe(fixture.targetHash)
          }

          if (state === 'verified') {
            expect(results).toEqual([
              { journalId, operation: 'remove', from: 'verified', to: 'committed', action: 'committed' },
            ])
          }
          if (state === 'committed') expect(results).toEqual([])

          expect(artifacts(fixture)).toEqual([])
          expect(backupCount(fixture.dataDir)).toEqual({
            complete: state === 'planned' ? 0 : 1,
            temporary: 0,
          })
          if (state !== 'planned') {
            expect(listBackups(join(fixture.dataDir, 'backups'))).toEqual([
              expect.objectContaining({ operation: 'remove', layout: 'file', fileCount: 1 }),
            ])
          }
        } finally {
          db.close()
        }
      })
    }
  })

  describe('flat restore', () => {
    for (const state of FREEZE_STATES) {
      it(`freezes at ${state} and the next launch leaves the file whole or absent`, async () => {
        const fixture = createFlatRestoreFixture()
        const { child, marker, stderr } = spawnWrite(
          fixture,
          'restore',
          state,
          FLAT_TARGET,
          FLAT_RESOURCE,
          fixture.backupId,
        )
        const journalId = await waitForMarker(child, marker, stderr)
        await killAndWait(child)

        const db = openFixtureDb(fixture.dataDir)
        try {
          expect(readJournal(db, journalId)).toMatchObject({ state, operation: 'restore' })
          // The restore writes one file, so a kill leaves it whole or not at
          // all; nothing is ever half-copied at the target.
          expect(existsSync(fixture.target)).toBe(RESTORE_TARGET_PRESENT.has(state))
          if (RESTORE_TARGET_PRESENT.has(state)) expect(treeHash(fixture.target)).toBe(fixture.targetHash)

          const results = recoverJournals({
            db,
            home: fixture.home.home,
            backupsRoot: join(fixture.dataDir, 'backups'),
          })

          const reconciled = readJournal(db, journalId)
          if (state === 'verified' || state === 'committed') {
            expect(reconciled?.state).toBe('committed')
            expect(treeHash(fixture.target)).toBe(fixture.targetHash)
          } else {
            expect(reconciled?.state).toBe('failed')
            expect(existsSync(fixture.target)).toBe(false)
          }

          if (state === 'verified') {
            expect(results).toEqual([
              { journalId, operation: 'restore', from: 'verified', to: 'committed', action: 'committed' },
            ])
          }
          if (state === 'committed') expect(results).toEqual([])

          expect(artifacts(fixture)).toEqual([])
          expect(backupCount(fixture.dataDir)).toEqual({
            complete: state === 'planned' ? 1 : 2,
            temporary: 0,
          })
          if (state !== 'planned') {
            expect(listBackups(join(fixture.dataDir, 'backups'))[0]).toMatchObject({
              operation: 'restore',
              layout: 'tree',
              targetExisted: false,
              fileCount: 0,
            })
          }
        } finally {
          db.close()
        }
      })
    }
  })

  it('reconciles a killed write through the launch composition, not just the helper', async () => {
    const fixture = createInstallFixture()
    const { child, marker, stderr } = spawnWrite(fixture, 'install', 'staged')

    await waitForMarker(child, marker, stderr)
    await killAndWait(child)

    const composition = createCompositionFixture('harnspace-kill-launch-', {
      home: fixture.home,
      dataDir: fixture.dataDir,
    })
    try {
      const { db } = composition.open()
      expect(db.prepare('SELECT state FROM journal').get()).toEqual({ state: 'failed' })
      expect(existsSync(fixture.target)).toBe(false)
      expect(artifacts(fixture)).toEqual([])
    } finally {
      composition.dispose()
    }
  })

  it('rolls back an install whose rename landed before the journal said swapped', () => {
    const fixture = createInstallFixture()
    const plan = planInstall({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      sourcePath: fixture.home.home.resolve(SOURCE),
      targetPath: fixture.target,
      targetStatus: 'absent',
    })

    const db = openFixtureDb(fixture.dataDir)
    try {
      let journalId = ''
      expect(() =>
        executeInstall({
          db,
          home: fixture.home.home,
          backupsRoot: join(fixture.dataDir, 'backups'),
          plan,
          abort: {
            freezeAt: (state, id) => {
              if (state !== 'staged') return
              journalId = id
              renameSync(join(dirname(fixture.target), `.harnspace-stage-${id}`), fixture.target)
              throw new Error('crash after rename')
            },
          },
        }),
      ).toThrow('crash after rename')

      expect(readJournal(db, journalId)?.state).toBe('staged')
      expect(treeHash(fixture.target)).toBe(fixture.sourceHash)

      recoverJournals({ db, home: fixture.home.home, backupsRoot: join(fixture.dataDir, 'backups') })

      expect(readJournal(db, journalId)?.state).toBe('failed')
      expect(existsSync(fixture.target)).toBe(false)
      expect(artifacts(fixture)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('restores a remove whose rename landed before the journal said swapped', () => {
    const fixture = createRemoveFixture()
    const plan = planRemove({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      targetPath: fixture.target,
      targetStatus: 'managed',
      otherReaders: [],
    })

    const db = openFixtureDb(fixture.dataDir)
    try {
      let journalId = ''
      expect(() =>
        executeRemove({
          db,
          home: fixture.home.home,
          backupsRoot: join(fixture.dataDir, 'backups'),
          plan,
          abort: {
            freezeAt: (state, id) => {
              if (state !== 'backed-up') return
              journalId = id
              renameSync(fixture.target, join(dirname(fixture.target), `.harnspace-stage-${id}`))
              throw new Error('crash after rename')
            },
          },
        }),
      ).toThrow('crash after rename')

      expect(readJournal(db, journalId)?.state).toBe('backed-up')
      expect(existsSync(fixture.target)).toBe(false)

      recoverJournals({ db, home: fixture.home.home, backupsRoot: join(fixture.dataDir, 'backups') })

      expect(readJournal(db, journalId)?.state).toBe('failed')
      expect(treeHash(fixture.target)).toBe(fixture.targetHash)
      expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 1 })
      expect(artifacts(fixture)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('sweeps an incomplete backup at launch', () => {
    const fixture = createInstallFixture()
    const temporary = join(fixture.dataDir, 'backups', '.tmp-bkp_incomplete')
    mkdirSync(temporary, { recursive: true })

    const db = openFixtureDb(fixture.dataDir)
    try {
      recoverJournals({ db, home: fixture.home.home, backupsRoot: join(fixture.dataDir, 'backups') })
      expect(existsSync(temporary)).toBe(false)
    } finally {
      db.close()
    }
  })

  it('aborts before the backup when the target volume has no room', () => {
    const fixture = createInstallFixture()
    const plan = planInstall({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      sourcePath: fixture.home.home.resolve(SOURCE),
      targetPath: fixture.target,
      targetStatus: 'absent',
    })

    const db = openFixtureDb(fixture.dataDir)
    try {
      const outcome = executeInstall({
        db,
        home: fixture.home.home,
        backupsRoot: join(fixture.dataDir, 'backups'),
        plan,
        abort: { freezeAt: () => {} },
        availableBytes: () => 0,
      })

      expect(outcome.state).toBe('failed')
      expect(readJournal(db, outcome.journalId)?.failure?.code).toBe('insufficient-space')
      expect(existsSync(fixture.target)).toBe(false)
      expect(backupCount(fixture.dataDir)).toEqual({ complete: 0, temporary: 0 })
      expect(artifacts(fixture)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('aborts on the source hash re-check with the target untouched', () => {
    const fixture = createInstallFixture()
    const plan = planInstall({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      sourcePath: fixture.home.home.resolve(SOURCE),
      targetPath: fixture.target,
      targetStatus: 'absent',
    })

    fixture.home.write(`${SOURCE}/SKILL.md`, '---\nname: deploy\ndescription: Edited.\n---\n')

    const db = openFixtureDb(fixture.dataDir)
    try {
      const outcome = executeInstall({
        db,
        home: fixture.home.home,
        backupsRoot: join(fixture.dataDir, 'backups'),
        plan,
        abort: { freezeAt: () => {} },
      })

      expect(outcome.state).toBe('failed')
      expect(readJournal(db, outcome.journalId)?.failure?.code).toBe('source-changed')
      expect(existsSync(fixture.target)).toBe(false)
      expect(artifacts(fixture)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('rejects a second write instead of queueing it', () => {
    const fixture = createInstallFixture()
    const plan = planInstall({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      sourcePath: fixture.home.home.resolve(SOURCE),
      targetPath: fixture.target,
      targetStatus: 'absent',
    })

    const db = openFixtureDb(fixture.dataDir)
    try {
      let rejected: unknown
      const options = {
        db,
        home: fixture.home.home,
        backupsRoot: join(fixture.dataDir, 'backups'),
        plan,
      }
      const outcome = executeInstall({
        ...options,
        abort: {
          freezeAt: (state) => {
            if (state !== 'planned') return
            try {
              executeInstall({ ...options, abort: { freezeAt: () => {} } })
            } catch (error) {
              rejected = error
            }
          },
        },
      })

      expect(outcome.state).toBe('committed')
      expect(rejected).toBeInstanceOf(WriteInProgressError)
    } finally {
      db.close()
    }
  })

  it('refuses a rename onto a target that appeared after planning, without losing it', () => {
    const fixture = createInstallFixture()
    const plan = planInstall({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      sourcePath: fixture.home.home.resolve(SOURCE),
      targetPath: fixture.target,
      targetStatus: 'absent',
    })
    expect(plan.conflicts).toEqual([])

    // Someone creates the target between preview and confirm. The plan's hash
    // re-check is not what catches this; `rename` onto a non-empty directory is.
    mkdirSync(dirname(fixture.target), { recursive: true })
    fixture.home.write(`${TARGET}/SKILL.md`, 'not ours\n')

    const db = openFixtureDb(fixture.dataDir)
    try {
      const outcome = executeInstall({
        db,
        home: fixture.home.home,
        backupsRoot: join(fixture.dataDir, 'backups'),
        plan,
        abort: { freezeAt: () => {} },
      })

      expect(outcome.state).toBe('failed')
      expect(readJournal(db, outcome.journalId)?.failure?.code).toBe('target-exists')
      expect(readFileSync(join(fixture.target, 'SKILL.md'), 'utf8')).toBe('not ours\n')
      expect(artifacts(fixture)).toEqual([])
      expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 0 })
    } finally {
      db.close()
    }
  })

  it('completes an uninterrupted install and records the baseline', () => {
    const fixture = createInstallFixture()
    const plan = planInstall({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      sourcePath: fixture.home.home.resolve(SOURCE),
      targetPath: fixture.target,
      targetStatus: 'absent',
    })

    const db = openFixtureDb(fixture.dataDir)
    try {
      const outcome = executeInstall({
        db,
        home: fixture.home.home,
        backupsRoot: join(fixture.dataDir, 'backups'),
        plan,
        abort: { freezeAt: () => {} },
      })

      expect(outcome.state).toBe('committed')
      expect(treeHash(fixture.target)).toBe(fixture.sourceHash)
      expect(readJournal(db, outcome.journalId)?.state).toBe('committed')
      expect(
        db
          .prepare('SELECT tree_hash, origin_path FROM managed_installation WHERE agent_id = ? AND path = ?')
          .get('opencode', TARGET),
      ).toEqual({ tree_hash: fixture.sourceHash, origin_path: `~/${SOURCE}` })
      expect(artifacts(fixture)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('completes an uninterrupted remove and deletes the record', () => {
    const fixture = createRemoveFixture()
    const plan = planRemove({
      home: fixture.home.home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: RESOURCE,
      targetPath: fixture.target,
      targetStatus: 'managed',
      otherReaders: [],
    })

    const db = openFixtureDb(fixture.dataDir)
    try {
      const outcome = executeRemove({
        db,
        home: fixture.home.home,
        backupsRoot: join(fixture.dataDir, 'backups'),
        plan,
        abort: { freezeAt: () => {} },
      })

      expect(outcome.state).toBe('committed')
      expect(existsSync(fixture.target)).toBe(false)
      expect(db.prepare('SELECT COUNT(*) AS count FROM managed_installation').get()).toEqual({ count: 0 })
      expect(artifacts(fixture)).toEqual([])
      expect(backupCount(fixture.dataDir)).toEqual({ complete: 1, temporary: 0 })
    } finally {
      db.close()
    }
  })
})
