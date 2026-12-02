import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Database } from 'better-sqlite3'

import { createComposition } from '../../src/main/composition'
import { openIndexDatabase } from '../../src/main/db/database'
import { createLogSink } from '../../src/main/diagnostics/log'
import type { DiagnosticHost } from '../../src/main/diagnostics/snapshot'
import type { SenderFacts } from '../../src/main/ipc/guard'
import type { Caps } from '../../src/main/scan/caps'
import type { Invoker } from '../../src/main/ipc/registry'
import type { WriteService } from '../../src/main/write/service'
import type { ScanProgress } from '../../src/shared/ipc/events'
import type { AppState, Theme } from '../../src/shared/ipc/state'
import type { WriteProgress } from '../../src/shared/write'
import { createFixtureHome, type FixtureHome } from './fixture-home'

export const APP_VERSION = '1.2.3'

/** The trusted sender the app's own window presents. */
export const TRUSTED_SENDER: SenderFacts = { isTrusted: true, origin: 'app://harnspace', senderId: 1 }

export interface CompositionHarness {
  readonly db: Database
  readonly invoke: Invoker['invoke']
  readonly writes: WriteService
}

export interface CompositionFixtureOptions {
  /** A fixture home the test populated; a throwaway empty one by default. */
  readonly home?: FixtureHome
  /** A directory the test owns, e.g. one a killed child already opened. */
  readonly dataDir?: string
  /**
   * Whether this fixture is an established install. Defaults to true so the
   * launch scan still runs; Setup's own tests pass false to exercise the fresh
   * first run, where nothing is read before disclosure.
   */
  readonly setupCompleted?: boolean
  /** Where `system:reveal` would send Finder. */
  readonly reveal?: (path: string) => void
  /** Where `mcp:copyJson` would put its text; a spy in a test. */
  readonly writeClipboard?: (text: string) => void
  /** Where `writes:previewInstall` would ask for a folder; a test names one. */
  readonly pickDirectory?: () => Promise<string | null>
  /** Native appearance applied from the saved theme; a spy in a test. */
  readonly applyThemeSource?: (theme: Theme) => void
  /** `writes:progress`, collected by a test that asserts the journal's steps. */
  readonly pushWriteProgress?: (progress: WriteProgress) => void
  /** Fixed clock, so a fixture's scan timestamps are predictable. */
  readonly now?: () => Date
  /** The scan's checkpoint await; a test holds it open to cancel mid-run. */
  readonly turn?: () => Promise<void>
  /** The scan's read caps; a test makes one getter throw to force a failed pass. */
  readonly caps?: Caps
  /** The version block Copy diagnostics prints. */
  readonly host?: DiagnosticHost
  /** Quarantined database paths the snapshot should name. */
  readonly quarantinedPaths?: readonly string[]
}

export interface CompositionFixture {
  /** The index file every `open` shares. */
  readonly file: string
  /** The log the composition writes; a test reads the closed events it emitted. */
  readonly logFile: string
  /** The agent tree every launch scans; nothing outside it can be read. */
  readonly home: FixtureHome
  /** Build the composition over the same file; call again to relaunch. */
  open(push?: (state: AppState) => void, pushProgress?: (progress: ScanProgress) => void): CompositionHarness
  /** Close every connection still open and remove the directory; safe to call twice. */
  dispose(): void
}

export interface LogRecord {
  readonly event: string
  readonly [field: string]: unknown
}

/** The parsed log lines, oldest first; an absent file reads as no lines. */
export const logEvents = (file: string): LogRecord[] => {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return []
  }
  return text
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as LogRecord)
}

/**
 * The app's real wiring over a throwaway index, log and home, so a test enters
 * the same interface the launch does. The pushes are injectable because a test
 * that asserts the reply leaves them idle and a composition's test supplies
 * spies.
 */
export const createCompositionFixture = (
  prefix: string,
  options: CompositionFixtureOptions = {},
): CompositionFixture => {
  const directory = options.dataDir ?? mkdtempSync(join(tmpdir(), prefix))
  const file = join(directory, 'index.sqlite')
  const logFile = join(directory, 'logs', 'main.log')
  const connections: Database[] = []
  const home = options.home ?? createFixtureHome()
  const shouldDisposeHome = options.home === undefined
  const shouldDisposeDirectory = options.dataDir === undefined

  return {
    file,
    logFile,
    home,
    open: (push = () => {}, pushProgress = () => {}) => {
      const opened = openIndexDatabase({ file, migrationsFolder: join(process.cwd(), 'drizzle') })
      if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)
      connections.push(opened.db)

      const log = createLogSink({ file: logFile, sessionId: 'ses_test' })
      if (options.setupCompleted !== false) {
        opened.db
          .prepare(
            'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          )
          .run('setup_completed', JSON.stringify(true))
      }
      const composition = createComposition({
        db: opened.db,
        log,
        appVersion: APP_VERSION,
        home: home.home,
        backupsRoot: join(directory, 'backups'),
        reveal: options.reveal ?? (() => {}),
        writeClipboard: options.writeClipboard ?? (() => {}),
        pickDirectory: options.pickDirectory ?? (async () => null),
        applyThemeSource: options.applyThemeSource ?? (() => {}),
        push: push,
        pushProgress: pushProgress,
        pushWriteProgress: options.pushWriteProgress ?? (() => {}),
        now: options.now,
        turn: options.turn,
        ...(options.caps === undefined ? {} : { caps: options.caps }),
        ...(options.host === undefined ? {} : { host: options.host }),
        ...(options.quarantinedPaths === undefined ? {} : { quarantinedPaths: options.quarantinedPaths }),
      })

      return { db: opened.db, invoke: composition.invoker.invoke, writes: composition.writes }
    },
    dispose: () => {
      for (const db of connections.splice(0)) {
        // A test may have closed it already; better-sqlite3 keeps `open` false after close.
        try {
          if (db.open) db.close()
        } catch {
          // Already closed.
        }
      }
      if (shouldDisposeDirectory) rmSync(directory, { recursive: true, force: true })
      if (shouldDisposeHome) home.dispose()
    },
  }
}
