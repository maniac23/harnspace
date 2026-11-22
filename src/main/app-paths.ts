import { join } from 'node:path'

import { app } from 'electron'

import { devUserDataDir, resolveDataDirOverride, resolveHomeRoot, type HomeRoot } from './paths'

/**
 * The paths a launch needs before `ready`. Development gets its own `userData`
 * so a migration cannot silently upgrade the index of a shipped app, and
 * therefore its own log directory too (`docs/architecture/diagnostics.md`).
 *
 * This is the only half of path resolution that needs a ready Electron app.
 * Keeping it out of `paths.ts` lets a fixture home be built in a plain Node
 * test without loading Electron at all — which is also what stops parallel
 * Vitest workers from racing to download the Electron binary.
 */

export interface AppPaths {
  readonly userData: string
  readonly databaseFile: string
  readonly logFile: string
  /** `backup-format.md`'s one directory of backup folders. */
  readonly backupsDir: string
  /**
   * The agent tree every scan and write resolves against, not the app's data.
   * The rest of `AppPaths` is Electron's; a test builds this half with
   * `createHomeRoot`.
   */
  readonly home: HomeRoot
}

/** Test harnesses point the whole app at a temporary data directory. */
export const resolveAppPaths = (): AppPaths => {
  const home = resolveHomeRoot()
  const override = resolveDataDirOverride()
  if (override !== undefined) {
    app.setPath('userData', override)
    // A packaged harness must not write into the developer's real log folder.
    app.setPath('logs', join(override, 'logs'))
  } else {
    // A shipped build and a dev build must not share an index: a migration in
    // one would silently upgrade the other's durable tables. The headless write
    // harness resolves the same `-dev` directory from the home root.
    if (!app.isPackaged) app.setPath('userData', devUserDataDir(home))
    if (!app.isPackaged) app.setPath('logs', join(app.getPath('userData'), 'logs'))
  }

  const userData = app.getPath('userData')
  return {
    userData,
    databaseFile: join(userData, 'index.sqlite'),
    logFile: join(app.getPath('logs'), 'main.log'),
    backupsDir: join(userData, 'backups'),
    home,
  }
}
