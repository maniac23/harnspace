import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { openIndexDatabase } from '../../src/main/db/database'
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
 * with `AGENT_HUB_ABORT_AT` naming a journal state; the abort hook writes a
 * marker and stops the process, and the test kills it with `SIGKILL`. What is
 * on disk is then asserted twice: once as the kill left it, and once after the
 * launch recovery the app runs before its first scan.
 *
 * Every path is inside a fixture home. The child gets `AGENT_HUB_HOME`, and
 * `paths.ts` refuses to fall back to the real home under test.
 */

const TSX = join(process.cwd(), 'node_modules', '.bin', 'tsx')
const CHILD = join(process.cwd(), 'test', 'support', 'write-child.ts')
const MIGRATIONS = join(process.cwd(), 'drizzle')

const SOURCE = '.origins/deploy'
const TARGET = '.config/opencode/skills/deploy'
const RESOURCE = 'deploy'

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
  const dataDir = mkdtempSync(join(tmpdir(), 'agent-hub-kill-'))
  fixtures.push({ home, dataDir })

  writeSourceSkill(home)
  const sourceHash = treeHash(home.home.resolve(SOURCE))
  if (sourceHash === null) throw new Error('the fixture source must hash')

  return { home, dataDir, target: home.home.resolve(TARGET), sourceHash }
}

const createRemoveFixture = (): KillFixture & { readonly targetHash: string } => {
  const home = createFixtureHome()
  const dataDir = mkdtempSync(join(tmpdir(), 'agent-hub-kill-'))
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

const openFixtureDb = (dataDir: string): Database => {
  const opened = openIndexDatabase({ file: join(dataDir, 'index.sqlite'), migrationsFolder: MIGRATIONS })
  if (opened.kind !== 'ready') throw new Error(`the fixture index did not open: ${opened.kind}`)
  return opened.db
}

const spawnWrite = (
  fixture: KillFixture,
  mode: 'install' | 'remove',
  state: FreezeState,
): { child: ChildProcess; marker: string; stderr: () => string } => {
  const marker = join(fixture.dataDir, `marker-${mode}-${state}.json`)
  const child = spawn(TSX, [CHILD], {
    env: {
      ...process.env,
      AGENT_HUB_HOME: fixture.home.root,
      AGENT_HUB_DATA_DIR: fixture.dataDir,
      AGENT_HUB_CHILD_MODE: mode,
      AGENT_HUB_SOURCE: SOURCE,
      AGENT_HUB_TARGET: TARGET,
      AGENT_HUB_RESOURCE: RESOURCE,
      AGENT_HUB_ABORT_AT: state,
      AGENT_HUB_ABORT_MARKER: marker,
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
  await vi.waitFor(
    () => {
      if (!existsSync(marker)) throw new Error(`the child has not frozen yet: ${stderr()}`)
    },
    { timeout: 20_000, interval: 25 },
  )

  const parsed = JSON.parse(readFileSync(marker, 'utf8')) as { state: FreezeState; journalId: string }
  return parsed.journalId
}

const killAndWait = async (child: ChildProcess): Promise<void> => {
  child.kill('SIGKILL')
  await once(child, 'exit')
}

const artifacts = (fixture: KillFixture): string[] => {
  const parent = dirname(fixture.target)
  if (!existsSync(parent)) return []
  return readdirSync(parent).filter((name) => name.startsWith('.agent-hub-'))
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

  it('reconciles a killed write through the launch composition, not just the helper', async () => {
    const fixture = createInstallFixture()
    const { child, marker, stderr } = spawnWrite(fixture, 'install', 'staged')

    await waitForMarker(child, marker, stderr)
    await killAndWait(child)

    const composition = createCompositionFixture('agent-hub-kill-launch-', {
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
              renameSync(join(dirname(fixture.target), `.agent-hub-stage-${id}`), fixture.target)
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
              renameSync(fixture.target, join(dirname(fixture.target), `.agent-hub-stage-${id}`))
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
