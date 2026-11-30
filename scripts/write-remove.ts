import { join } from 'node:path'

import type { Database } from 'better-sqlite3'

import { adapters } from '../src/main/adapters/registry'
import { displayHomePath, resolveHomePath } from '../src/main/adapters/home-path'
import { readIndex } from '../src/main/db/importer'
import type { HomeRoot } from '../src/main/paths'
import type { AgentId } from '../src/shared/agents'
import type { InstallationStatus, ScanResult } from '../src/shared/scan'
import { listBackups } from '../src/main/write/backup'
import { readJournal } from '../src/main/write/journal'
import { planRemove } from '../src/main/write/plan'
import { readersOf } from '../src/main/write/readers'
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
 * M3's headless remove: the same composition the app builds, one write in, one
 * scan after it, and the journal, backup, readers and the target's fate printed
 * as JSON. It is the demo `docs/product/plan.md` names —
 *
 *   pnpm write:remove --agent opencode --name deploy
 *
 * and it defaults to the development build's own data directory under the
 * resolved home root, so a run against the real home leaves the backup and the
 * journal entry the app can see. Every other test drives it against a fixture
 * home.
 */

interface HarnessArgs {
  readonly agent: AgentId
  readonly name: string
  /** The source to remove from; the agent's native skill source by default. */
  readonly sourceId?: string
  readonly home: HomeRoot
  readonly dataDir: string
}

const parseArgs = (argv: readonly string[]): HarnessArgs => {
  const flags = parseFlags(argv)
  const agent = agentFlag(flags)

  const name = flags.get('name')
  if (name === undefined || name.length === 0) throw new Error('--name is required')

  const { home, dataDir } = homeOf(flags)
  return { agent, name, sourceId: flags.get('source'), home, dataDir }
}

const removeTarget = (args: HarnessArgs): { sourceId: string; targetPath: string } => {
  const adapter = adapters.find((candidate) => candidate.descriptor.agentId === args.agent)
  if (adapter === undefined) throw new Error(`no adapter for ${args.agent}`)

  // The native skill source is the one install writes into (#33), so it is the
  // default this harness removes from. `--source` reaches a compatibility
  // location such as `~/.agents/skills`, where a Detected installation is
  // removable on exactly the same terms.
  const source =
    args.sourceId === undefined
      ? adapter.descriptor.sources.find((candidate) => candidate.kind === 'skill' && candidate.role === 'native')
      : adapter.descriptor.sources.find((candidate) => candidate.kind === 'skill' && candidate.id === args.sourceId)
  if (source === undefined) {
    throw new Error(
      args.sourceId === undefined
        ? `${args.agent} declares no native skill source`
        : `${args.agent} declares no skill source ${args.sourceId}`,
    )
  }

  return { sourceId: source.id, targetPath: join(resolveHomePath(args.home, source.path), args.name) }
}

const statusOf = (
  scan: ScanResult | null,
  targetPath: string,
  agentId: AgentId,
  sourceId: string,
): InstallationStatus | undefined => {
  const installation = scan?.installations.find(
    (candidate) =>
      candidate.resolvedPath === targetPath &&
      candidate.agentId === agentId &&
      candidate.sourceId === sourceId &&
      candidate.kind === 'skill',
  )
  return installation?.status
}

const run = async (): Promise<number> => {
  const args = parseArgs(process.argv.slice(2))
  const { sourceId, targetPath } = removeTarget(args)
  const targetView = args.home.isWithin(targetPath) ? displayHomePath(args.home, targetPath) : targetPath

  const db: Database = openIndex(args.dataDir)
  const backupsRoot = join(args.dataDir, 'backups')

  try {
    // The composition's launch pass is what tells this harness the Installation
    // it is about to remove and every other reader of the same path.
    const composition = createHeadlessComposition({ db, home: args.home, dataDir: args.dataDir })

    const scan = readIndex(db)
    const status = statusOf(scan, targetPath, args.agent, sourceId)
    const readers = readersOf({
      adapters: adapters.map((adapter) => adapter.descriptor),
      home: args.home,
      agentId: args.agent,
      sourceId,
      targetPath,
    })

    const plan = planRemove({
      home: args.home,
      agentId: args.agent,
      sourceId,
      resourceName: args.name,
      targetPath,
      // A path the last scan did not list is `absent` as of that scan, exactly
      // as the install harness treats a name it never saw.
      targetStatus: status ?? 'absent',
      otherReaders: readers,
    })

    if (plan.conflicts.length > 0) {
      writeJson({ status: 'blocked', target: targetView, readers, conflicts: plan.conflicts })
      return 2
    }

    const executed = await composition.writes.remove(plan)
    const journal = readJournal(db, executed.outcome.journalId)
    const installation =
      executed.scan?.installations.find(
        (candidate) =>
          candidate.resolvedPath === targetPath && candidate.agentId === args.agent && candidate.sourceId === sourceId,
      ) ?? null

    writeJson({
      status: executed.outcome.state,
      target: targetView,
      targetStatus: plan.targetStatus,
      fileCount: plan.fileCount,
      readers: plan.otherReaders,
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
