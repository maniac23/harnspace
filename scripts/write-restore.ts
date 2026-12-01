import { join } from 'node:path'

import type { Database } from 'better-sqlite3'

import { displayHomePath } from '../src/main/adapters/home-path'
import { readIndex } from '../src/main/db/importer'
import type { HomeRoot } from '../src/main/paths'
import type { AgentId } from '../src/shared/agents'
import type { InstallationStatus, ScanResult } from '../src/shared/scan'
import { listBackups, readBackupManifest, verifyBackup } from '../src/main/write/backup'
import { readJournal } from '../src/main/write/journal'
import { planRestore, conflictForBackupProblem } from '../src/main/write/plan'
import { resolveStoredPath } from '../src/main/write/paths'
import { backupSummary, createHeadlessComposition, homeOf, openIndex, parseFlags, writeJson } from './harness'

/**
 * M3's headless restore: verify a backup at all three levels, plan against the
 * current target, then run the same composition the app builds and print the
 * paths it recreates, the files that drifted, the journal, the backup it took
 * of the current state, and the retained count:
 *
 *   pnpm write:restore --backup bkp_01JAXK9W3M8RZ5YQ2N4C7T
 *
 * The backup id is the only input; its manifest names the Installation and the
 * target, so a restore cannot be pointed at a different path by accident.
 */

interface HarnessArgs {
  readonly backupId: string
  readonly home: HomeRoot
  readonly dataDir: string
}

const parseArgs = (argv: readonly string[]): HarnessArgs => {
  const flags = parseFlags(argv)
  const backupId = flags.get('backup')
  if (backupId === undefined || backupId.length === 0) throw new Error('--backup is required')

  const { home, dataDir } = homeOf(flags)
  return { backupId, home, dataDir }
}

const statusOf = (
  scan: ScanResult | null,
  targetPath: string,
  agentId: AgentId,
  sourceId: string,
): InstallationStatus | undefined =>
  scan?.installations.find(
    (candidate) =>
      candidate.resolvedPath === targetPath &&
      candidate.agentId === agentId &&
      candidate.sourceId === sourceId &&
      candidate.kind === 'skill',
  )?.status

const run = async (): Promise<number> => {
  const args = parseArgs(process.argv.slice(2))

  const db: Database = openIndex(args.dataDir)
  const backupsRoot = join(args.dataDir, 'backups')

  try {
    const composition = createHeadlessComposition({ db, home: args.home, dataDir: args.dataDir })

    const verification = verifyBackup(backupsRoot, args.backupId)
    if (!verification.isUsable) {
      // An unusable backup may still parse enough to name its target, which is
      // the only fact a blocked reply can offer.
      const unverifiedManifest = readBackupManifest(backupsRoot, args.backupId)
      const unverifiedTarget =
        unverifiedManifest === null ? null : resolveStoredPath(args.home, unverifiedManifest.targetPath)
      const conflict = conflictForBackupProblem(verification.problem, verification.message)
      writeJson({
        status: 'blocked',
        backup: args.backupId,
        problem: verification.problem,
        target:
          unverifiedTarget === null || !args.home.isWithin(unverifiedTarget)
            ? null
            : displayHomePath(args.home, unverifiedTarget),
        conflicts: [conflict],
      })
      return 2
    }

    const { manifest } = verification
    const targetPath = resolveStoredPath(args.home, manifest.targetPath)
    const targetView = args.home.isWithin(targetPath) ? displayHomePath(args.home, targetPath) : targetPath
    const scan = readIndex(db)
    const status = statusOf(scan, targetPath, manifest.agentId, manifest.sourceId)

    const planned = planRestore({
      home: args.home,
      backupsRoot,
      backupId: args.backupId,
      targetStatus: status ?? 'absent',
    })

    if (planned.kind === 'unusable') {
      writeJson({ status: 'blocked', backup: args.backupId, target: targetView, conflicts: planned.conflicts })
      return 2
    }

    const { plan } = planned
    if (plan.conflicts.length > 0) {
      writeJson({
        status: 'blocked',
        backup: args.backupId,
        target: targetView,
        conflicts: plan.conflicts,
        warnings: plan.warnings,
      })
      return 2
    }

    const executed = await composition.writes.restore(plan)
    const journal = readJournal(db, executed.outcome.journalId)
    const installation =
      executed.scan?.installations.find(
        (candidate) =>
          candidate.resolvedPath === targetPath &&
          candidate.agentId === plan.agentId &&
          candidate.sourceId === plan.sourceId,
      ) ?? null

    writeJson({
      status: executed.outcome.state,
      backup: args.backupId,
      target: targetView,
      targetStatus: plan.targetStatus,
      operation: plan.kind,
      created: plan.restore?.createdPaths ?? [],
      replaced: plan.restore?.replacedPaths ?? [],
      deleted: plan.restore?.deletedPaths ?? [],
      unchanged: plan.restore?.unchangedPaths ?? [],
      fileCount: plan.fileCount,
      totalBytes: plan.totalBytes,
      warnings: plan.warnings,
      journal,
      backups: listBackups(backupsRoot).map(backupSummary),
      pruned: executed.pruned,
      installation,
    })

    return executed.outcome.state === 'committed' ? 0 : 1
  } finally {
    db.close()
  }
}

void run()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
