import { basename, join, resolve as resolvePath } from 'node:path'

import type { Database } from 'better-sqlite3'

import { adapters } from '../src/main/adapters/registry'
import { displayHomePath, resolveHomePath } from '../src/main/adapters/home-path'
import { readIndex } from '../src/main/db/importer'
import type { HomeRoot } from '../src/main/paths'
import type { AgentId } from '../src/shared/agents'
import type { InstallationStatus } from '../src/shared/scan'
import { listBackups } from '../src/main/write/backup'
import { readJournal } from '../src/main/write/journal'
import { planInstall } from '../src/main/write/plan'
import {
  agentFlag,
  backupSummary,
  createHeadlessComposition,
  homeOf,
  openIndex,
  parseFlags,
  writeJson,
} from './harness'

/**
 * M3's headless install: the same composition the app builds, one write in,
 * one scan after it, and the journal, backup and Installation printed as JSON.
 * It is the demo `docs/product/plan.md` names —
 *
 *   pnpm write:install --agent opencode --from ~/Developer/skills/deploy
 *
 * and it defaults to the development build's own data directory under the
 * resolved home root, so a run against the real home leaves a managed record and
 * a backup the app can see. The kill harness still runs against a fixture home;
 * this is the one harness meant to touch a real agent directory, and it only
 * does so when pointed at it.
 */

interface HarnessArgs {
  readonly agent: AgentId
  readonly from: string
  readonly name: string
  readonly home: HomeRoot
  readonly dataDir: string
}

const parseArgs = (argv: readonly string[]): HarnessArgs => {
  const flags = parseFlags(argv)
  const agent = agentFlag(flags)

  const fromValue = flags.get('from')
  if (fromValue === undefined) throw new Error('--from is required')

  const { home, dataDir } = homeOf(flags)
  if (!home.isWithin(resolvePath(fromValue))) {
    // Not a boundary on what a user may install — a boundary on what this
    // harness can promise. An outside path is a deliberate manual decision.
    process.stderr.write(`note: --from is outside the home root; the managed origin will be absolute\n`)
  }

  const from = resolvePath(fromValue)
  const name = flags.get('name') ?? basename(from)

  return { agent, from, name, home, dataDir }
}

const installTarget = (args: HarnessArgs): { sourceId: string; targetPath: string } => {
  const adapter = adapters.find((candidate) => candidate.descriptor.agentId === args.agent)
  if (adapter === undefined) throw new Error(`no adapter for ${args.agent}`)

  // The headless harness names the native skill source directly. The capability
  // that offers this to a user arrives with the preview (#36); here it would
  // only hide the one path this milestone exists to exercise.
  const source = adapter.descriptor.sources.find(
    (candidate) => candidate.kind === 'skill' && candidate.role === 'native',
  )
  if (source === undefined) throw new Error(`${args.agent} declares no native skill source`)

  return { sourceId: source.id, targetPath: join(resolveHomePath(args.home, source.path), args.name) }
}

const targetStatus = (db: Database, targetPath: string): InstallationStatus | 'absent' => {
  const installation = readIndex(db)?.installations.find((candidate) => candidate.resolvedPath === targetPath)
  return installation?.status ?? 'absent'
}

const run = async (): Promise<number> => {
  const args = parseArgs(process.argv.slice(2))
  const { sourceId, targetPath } = installTarget(args)
  const targetView = args.home.isWithin(targetPath) ? displayHomePath(args.home, targetPath) : targetPath

  const db = openIndex(args.dataDir)
  const backupsRoot = join(args.dataDir, 'backups')

  try {
    const composition = createHeadlessComposition({ db, home: args.home, dataDir: args.dataDir })

    const plan = planInstall({
      home: args.home,
      agentId: args.agent,
      sourceId,
      resourceName: args.name,
      sourcePath: args.from,
      targetPath,
      targetStatus: targetStatus(db, targetPath),
    })

    if (plan.conflicts.length > 0) {
      writeJson({ status: 'blocked', target: targetView, conflicts: plan.conflicts, warnings: plan.warnings })
      return 2
    }

    const executed = await composition.writes.install(plan)
    const journal = readJournal(db, executed.outcome.journalId)
    const installation = executed.scan?.installations.find((candidate) => candidate.resolvedPath === targetPath) ?? null

    writeJson({
      status: executed.outcome.state,
      target: targetView,
      fileCount: plan.fileCount,
      totalBytes: plan.totalBytes,
      warnings: plan.warnings,
      journal,
      backups: listBackups(backupsRoot).map(backupSummary),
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
