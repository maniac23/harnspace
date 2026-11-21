import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Database } from 'better-sqlite3'

import { createComposition } from '../../src/main/composition'
import { openIndexDatabase } from '../../src/main/db/database'
import { createLogSink } from '../../src/main/diagnostics/log'
import type { SenderFacts } from '../../src/main/ipc/guard'
import type { Invoker } from '../../src/main/ipc/registry'
import type { AppState } from '../../src/shared/ipc/state'
import { createFixtureHome, type FixtureHome } from './fixture-home'

export const APP_VERSION = '1.2.3'

/** The trusted sender the app's own window presents. */
export const TRUSTED_SENDER: SenderFacts = { isTrusted: true, origin: 'app://agent-hub', senderId: 1 }

export interface CompositionHarness {
  readonly db: Database
  readonly invoke: Invoker['invoke']
}

export interface CompositionFixtureOptions {
  /** A fixture home the test populated; a throwaway empty one by default. */
  readonly home?: FixtureHome
  /** Where `system:reveal` would send Finder. */
  readonly reveal?: (path: string) => void
  /** Fixed clock, so a fixture's scan timestamps are predictable. */
  readonly now?: () => Date
}

export interface CompositionFixture {
  /** The index file every `open` shares. */
  readonly file: string
  /** The agent tree every launch scans; nothing outside it can be read. */
  readonly home: FixtureHome
  /** Build the composition over the same file; call again to relaunch. */
  open(push?: (state: AppState) => void): CompositionHarness
  /** Close every connection still open and remove the directory; safe to call twice. */
  dispose(): void
}

/**
 * The app's real wiring over a throwaway index, log and home, so a test enters
 * the same interface the launch does. The push is injectable because a test that
 * asserts the reply leaves it idle and the composition's test supplies a spy.
 */
export const createCompositionFixture = (
  prefix: string,
  options: CompositionFixtureOptions = {},
): CompositionFixture => {
  const directory = mkdtempSync(join(tmpdir(), prefix))
  const file = join(directory, 'index.sqlite')
  const connections: Database[] = []
  const home = options.home ?? createFixtureHome()
  const shouldDisposeHome = options.home === undefined

  return {
    file,
    home,
    open: (push = () => {}) => {
      const opened = openIndexDatabase({ file, migrationsFolder: join(process.cwd(), 'drizzle') })
      if (opened.kind !== 'ready') throw new Error(`database did not open: ${opened.kind}`)
      connections.push(opened.db)

      const log = createLogSink({ file: join(directory, 'logs', 'main.log'), sessionId: 'ses_test' })
      const { invoke } = createComposition({
        db: opened.db,
        log,
        appVersion: APP_VERSION,
        home: home.home,
        reveal: options.reveal ?? (() => {}),
        push,
        now: options.now,
      })

      return { db: opened.db, invoke }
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
      rmSync(directory, { recursive: true, force: true })
      if (shouldDisposeHome) home.dispose()
    },
  }
}
