import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { captureBackup, listBackups } from '../../src/main/write/backup'
import { insertJournal, advanceJournal } from '../../src/main/write/journal'
import { planInstall, type WritePlan } from '../../src/main/write/plan'
import {
  BACKUP_LIMIT,
  journalReferencedBackupIds,
  lastKnownGoodBackupIds,
  pruneBackups,
  pruneBackupsForWrite,
} from '../../src/main/write/retention'
import type { ScanResult } from '../../src/shared/scan'
import { createCompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `write-path.md`'s retention and the two exemptions that keep it honest. The
 * cap is global; the journal a crash may still read and the newest backup of a
 * Drifted or Broken path are not candidates.
 */

const START = Date.parse('2026-11-01T00:00:00.000Z')
const STEP = 60_000

const fixtures: FixtureHome[] = []
const roots: string[] = []

const backupsRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'agent-hub-backups-'))
  roots.push(root)
  return root
}

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

const planFor = (home: FixtureHome, target: string): WritePlan => ({
  kind: 'remove',
  agentId: 'opencode',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: home.home.resolve(target),
  targetStatus: 'detected',
  entries: [],
  fileCount: 0,
  totalBytes: 0,
  otherReaders: [],
  conflicts: [],
  warnings: [],
})

const captureMany = (home: FixtureHome, root: string, target: string, count: number, offset = 0): void => {
  home.write(`${target}/SKILL.md`, `---\nname: deploy\ndescription: Backup ${offset}.\n---\n`)
  for (let index = 0; index < count; index += 1) {
    captureBackup({
      backupsRoot: root,
      home: home.home,
      plan: planFor(home, target),
      now: () => new Date(START + (offset + index) * STEP),
    })
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  for (const home of fixtures.splice(0)) home.dispose()
})

describe('backup retention', () => {
  it('caps at twenty, prunes the oldest and reports the pruned ids', () => {
    const home = fixtureHome()
    const root = backupsRoot()
    captureMany(home, root, '.config/opencode/skills/deploy', BACKUP_LIMIT + 1)

    const before = listBackups(root)
    expect(before).toHaveLength(BACKUP_LIMIT + 1)
    const oldest = before.at(-1)
    if (oldest === undefined) throw new Error('the fixture wrote no backup')

    const result = pruneBackups({
      backupsRoot: root,
      backups: before,
      journalReferenced: new Set(),
      lastKnownGood: new Set(),
    })

    expect(result.pruned).toEqual([oldest.id])
    expect(existsSync(join(root, oldest.id))).toBe(false)
    expect(listBackups(root)).toHaveLength(BACKUP_LIMIT)
  })

  it('never prunes a backup a journal still references', () => {
    const home = fixtureHome()
    const root = backupsRoot()
    captureMany(home, root, '.config/opencode/skills/deploy', BACKUP_LIMIT + 1)

    const before = listBackups(root)
    const oldest = before.at(-1)
    const secondOldest = before.at(-2)
    if (oldest === undefined || secondOldest === undefined) throw new Error('the fixture wrote too few backups')

    const result = pruneBackups({
      backupsRoot: root,
      backups: before,
      journalReferenced: new Set([oldest.id]),
      lastKnownGood: new Set(),
    })

    expect(result.pruned).toEqual([secondOldest.id])
    expect(existsSync(join(root, oldest.id))).toBe(true)
    expect(existsSync(join(root, secondOldest.id))).toBe(false)
  })

  it('never prunes the newest backup of a Drifted path', () => {
    const home = fixtureHome()
    const root = backupsRoot()
    const drifted = '.config/opencode/skills/drifted'
    const healthy = '.config/opencode/skills/healthy'

    // The Drifted path's only backup is the oldest on disk, so the cap alone
    // would take it.
    captureMany(home, root, drifted, 1)
    captureMany(home, root, healthy, BACKUP_LIMIT, 1)

    const before = listBackups(root)
    expect(before).toHaveLength(BACKUP_LIMIT + 1)
    const scan = {
      installations: [{ agentId: 'opencode', status: 'drifted', resolvedPath: home.home.resolve(drifted) }],
    } as unknown as ScanResult

    const lastKnownGood = lastKnownGoodBackupIds(before, home.home, scan)
    expect(lastKnownGood.size).toBe(1)
    const protectedId = [...lastKnownGood][0]
    if (protectedId === undefined) throw new Error('no backup was protected')

    const result = pruneBackups({
      backupsRoot: root,
      backups: before,
      journalReferenced: new Set(),
      lastKnownGood,
    })

    expect(result.pruned).toHaveLength(1)
    expect(result.pruned).not.toContain(protectedId)
    expect(existsSync(join(root, protectedId))).toBe(true)
    expect(listBackups(root)).toHaveLength(BACKUP_LIMIT)
  })

  it('reads a reference only from entries whose rollback may still need it', () => {
    const composition = createCompositionFixture('agent-hub-retention-')
    try {
      const { db } = composition.open()
      const at = '2026-11-22T12:00:00.000Z'
      const states = ['planned', 'swapped', 'verified', 'unresolved', 'committed', 'failed'] as const

      for (const [index, state] of states.entries()) {
        const id = `jrn_${index}`
        insertJournal(db, {
          id,
          operation: 'install',
          agentId: 'opencode',
          sourceId: 'skills-native',
          resourceName: 'deploy',
          targetPath: '.config/opencode/skills/deploy',
          createdAt: at,
        })
        advanceJournal(db, id, state, { backupId: `bkp_${index}`, now: at })
      }

      expect([...journalReferencedBackupIds(db)].sort()).toEqual(['bkp_0', 'bkp_1', 'bkp_2', 'bkp_3'])
    } finally {
      composition.dispose()
    }
  })

  it('prunes through the write seam with no journal or scan exemptions', () => {
    const home = fixtureHome()
    const root = backupsRoot()
    captureMany(home, root, '.config/opencode/skills/deploy', BACKUP_LIMIT + 2)

    const composition = createCompositionFixture('agent-hub-retention-write-')
    try {
      const { db } = composition.open()
      const pruned = pruneBackupsForWrite({ backupsRoot: root, db, home: home.home, scan: null })
      expect(pruned).toHaveLength(2)
      expect(listBackups(root)).toHaveLength(BACKUP_LIMIT)
    } finally {
      composition.dispose()
    }
  })

  it('reports the pruned count from the write that pushed the cap over', async () => {
    const home = fixtureHome()
    home.write('.origins/deploy/SKILL.md', '---\nname: deploy\ndescription: Ship a release.\n---\n')
    home.write('.config/opencode/opencode.json', '{}')

    const composition = createCompositionFixture('agent-hub-retention-service-', { home })
    try {
      const { writes } = composition.open()
      const root = join(dirname(composition.file), 'backups')
      captureMany(home, root, '.config/opencode/skills/seed', BACKUP_LIMIT)
      const oldest = listBackups(root).at(-1)
      if (oldest === undefined) throw new Error('the fixture wrote no seed backup')

      const installed = await writes.install(
        planInstall({
          home: home.home,
          agentId: 'opencode',
          sourceId: 'skills-native',
          resourceName: 'deploy',
          sourcePath: home.home.resolve('.origins/deploy'),
          targetPath: home.home.resolve('.config/opencode/skills/deploy'),
          targetStatus: 'absent',
        }),
      )

      expect(installed.outcome.state).toBe('committed')
      expect(installed.pruned).toEqual([oldest.id])
      expect(listBackups(root)).toHaveLength(BACKUP_LIMIT)
    } finally {
      composition.dispose()
    }
  })
})
