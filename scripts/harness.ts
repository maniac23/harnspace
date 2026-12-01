import { join, resolve as resolvePath } from 'node:path'

import type { Database } from 'better-sqlite3'

import { createComposition, type Composition } from '../src/main/composition'
import { openIndexDatabase } from '../src/main/db/database'
import { createLogSink } from '../src/main/diagnostics/log'
import { createHomeRoot, devUserDataDir, resolveHomeRoot, type HomeRoot } from '../src/main/paths'
import { AGENT_IDS, type AgentId } from '../src/shared/agents'
import type { BackupManifest } from '../src/main/write/backup'

/**
 * The scaffolding the two headless write demos share: the same flag parser, the
 * same index open, the same composition the app builds and the same JSON reply.
 * Each harness keeps only its own target resolution and plan, so a mechanic
 * proven in one cannot quietly differ in the other.
 */

export const MIGRATIONS = join(process.cwd(), 'drizzle')

export interface HarnessHome {
  readonly home: HomeRoot
  readonly dataDir: string
}

const isAgentId = (value: string): value is AgentId => (AGENT_IDS as readonly string[]).includes(value)

export const parseFlags = (argv: readonly string[]): Map<string, string> => {
  const values = new Map<string, string>()

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === undefined || !argument.startsWith('--')) continue
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`${argument} needs a value`)
    values.set(argument.slice(2), value)
    index += 1
  }

  return values
}

export const agentFlag = (flags: Map<string, string>): AgentId => {
  const value = flags.get('agent')
  if (value === undefined) throw new Error('--agent is required')
  if (!isAgentId(value)) throw new Error(`unknown agent: ${value}`)
  return value
}

export const homeOf = (flags: Map<string, string>): HarnessHome => {
  const homeValue = flags.get('home')
  const home = homeValue === undefined ? resolveHomeRoot() : createHomeRoot(resolvePath(homeValue))
  const dataDir = flags.get('data') ?? devUserDataDir(home)
  return { home, dataDir }
}

export const openIndex = (dataDir: string): Database => {
  const opened = openIndexDatabase({ file: join(dataDir, 'index.sqlite'), migrationsFolder: MIGRATIONS })
  if (opened.kind === 'version-skew')
    throw new Error(`the index was written by a newer app (schema ${opened.fileVersion})`)
  if (opened.kind === 'failed') throw new Error(`the index did not open: ${opened.code}`)
  return opened.db
}

/** The app's own wiring over the harness's home, index, log and backups. */
export const createHeadlessComposition = (options: {
  readonly db: Database
  readonly home: HomeRoot
  readonly dataDir: string
}): Composition => {
  // A headless write is not a first run: it needs the launch pass to know the
  // Installation and readers it is about to touch. The app defers that pass
  // until Setup completes, so the harness lends it a completed Setup without
  // keeping the flag: a person's own next launch still sees their real state.
  const stored = options.db.prepare('SELECT value FROM app_meta WHERE key = ?').get('setup_completed') as
    { value: string } | undefined
  options.db
    .prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('setup_completed', JSON.stringify(true))

  try {
    return createComposition({
      db: options.db,
      log: createLogSink({ file: join(options.dataDir, 'logs', 'main.log') }),
      appVersion: '0.0.0-harness',
      home: options.home,
      backupsRoot: join(options.dataDir, 'backups'),
      reveal: () => {},
      writeClipboard: () => {},
      pickDirectory: async () => null,
      applyThemeSource: () => {},
      push: () => {},
      pushProgress: () => {},
      pushWriteProgress: () => {},
    })
  } finally {
    // A crash must not leave a real install marked complete, which would skip
    // disclosure on the person's next launch.
    if (stored === undefined) {
      options.db.prepare('DELETE FROM app_meta WHERE key = ?').run('setup_completed')
    } else {
      options.db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(stored.value, 'setup_completed')
    }
  }
}

export const writeJson = (value: unknown): void => {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}

export const backupSummary = (manifest: BackupManifest) => ({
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
