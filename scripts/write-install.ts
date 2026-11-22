import { basename, join, resolve as resolvePath } from 'node:path'

import type { Database } from 'better-sqlite3'

import { adapters } from '../src/main/adapters/registry'
import { displayHomePath, resolveHomePath } from '../src/main/adapters/home-path'
import { createComposition } from '../src/main/composition'
import { openIndexDatabase } from '../src/main/db/database'
import { readIndex } from '../src/main/db/importer'
import { createLogSink } from '../src/main/diagnostics/log'
import { createHomeRoot, devUserDataDir, resolveHomeRoot, type HomeRoot } from '../src/main/paths'
import { AGENT_IDS, type AgentId } from '../src/shared/agents'
import type { InstallationStatus } from '../src/shared/scan'
import { listBackups } from '../src/main/write/backup'
import { readJournal } from '../src/main/write/journal'
import { planInstall } from '../src/main/write/plan'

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

const MIGRATIONS = join(process.cwd(), 'drizzle')

interface HarnessArgs {
  readonly agent: AgentId
  readonly from: string
  readonly name: string
  readonly home: HomeRoot
  readonly dataDir: string
}

const isAgentId = (value: string): value is AgentId => (AGENT_IDS as readonly string[]).includes(value)

const parseArgs = (argv: readonly string[]): HarnessArgs => {
  const values = new Map<string, string>()

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === undefined || !argument.startsWith('--')) continue
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`${argument} needs a value`)
    values.set(argument.slice(2), value)
    index += 1
  }

  const agentValue = values.get('agent')
  if (agentValue === undefined) throw new Error('--agent is required')
  if (!isAgentId(agentValue)) throw new Error(`unknown agent: ${agentValue}`)

  const fromValue = values.get('from')
  if (fromValue === undefined) throw new Error('--from is required')

  const homeValue = values.get('home')
  const home = homeValue === undefined ? resolveHomeRoot() : createHomeRoot(resolvePath(homeValue))
  if (!home.isWithin(resolvePath(fromValue))) {
    // Not a boundary on what a user may install — a boundary on what this
    // harness can promise. An outside path is a deliberate manual decision.
    process.stderr.write(`note: --from is outside the home root; the managed origin will be absolute\n`)
  }

  const from = resolvePath(fromValue)
  const name = values.get('name') ?? basename(from)
  const dataDir = values.get('data') ?? devUserDataDir(home)

  return { agent: agentValue, from, name, home, dataDir }
}

const openIndex = (dataDir: string): Database => {
  const opened = openIndexDatabase({ file: join(dataDir, 'index.sqlite'), migrationsFolder: MIGRATIONS })
  if (opened.kind === 'version-skew')
    throw new Error(`the index was written by a newer app (schema ${opened.fileVersion})`)
  if (opened.kind === 'failed') throw new Error(`the index did not open: ${opened.code}`)
  return opened.db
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

const backupSummary = (manifest: ReturnType<typeof listBackups>[number]) => ({
  id: manifest.id,
  createdAt: manifest.createdAt,
  operation: manifest.operation,
  agentId: manifest.agentId,
  sourceId: manifest.sourceId,
  resourceName: manifest.resourceName,
  targetPath: manifest.targetPath,
  targetExisted: manifest.targetExisted,
  fileCount: manifest.fileCount,
  totalBytes: manifest.totalBytes,
})

const run = async (): Promise<number> => {
  const args = parseArgs(process.argv.slice(2))
  const { sourceId, targetPath } = installTarget(args)
  const targetView = args.home.isWithin(targetPath) ? displayHomePath(args.home, targetPath) : targetPath

  const db = openIndex(args.dataDir)
  const log = createLogSink({ file: join(args.dataDir, 'logs', 'main.log') })
  const backupsRoot = join(args.dataDir, 'backups')

  try {
    const composition = createComposition({
      db,
      log,
      appVersion: '0.0.0-harness',
      home: args.home,
      backupsRoot,
      reveal: () => {},
      writeClipboard: () => {},
      push: () => {},
      pushProgress: () => {},
    })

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
      process.stdout.write(
        `${JSON.stringify({ status: 'blocked', target: targetView, conflicts: plan.conflicts, warnings: plan.warnings }, null, 2)}\n`,
      )
      return 2
    }

    const executed = await composition.writes.install(plan)
    const journal = readJournal(db, executed.outcome.journalId)
    const installation = executed.scan?.installations.find((candidate) => candidate.resolvedPath === targetPath) ?? null

    process.stdout.write(
      `${JSON.stringify(
        {
          status: executed.outcome.state,
          target: targetView,
          fileCount: plan.fileCount,
          totalBytes: plan.totalBytes,
          warnings: plan.warnings,
          journal,
          backups: listBackups(backupsRoot).map(backupSummary),
          installation,
        },
        null,
        2,
      )}\n`,
    )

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
