import { join } from 'node:path'

import { app } from 'electron'

export interface AppPaths {
  readonly userData: string
  readonly databaseFile: string
  readonly logFile: string
}

/** Test harnesses point the whole app at a temporary data directory. */
const DATA_DIR_OVERRIDE = 'AGENT_HUB_DATA_DIR'

/**
 * The paths a launch needs before `ready`. Development gets its own `userData`
 * so a migration cannot silently upgrade the index of a shipped app, and
 * therefore its own log directory too (`docs/architecture/diagnostics.md`).
 */
export const resolveAppPaths = (): AppPaths => {
  const override = process.env[DATA_DIR_OVERRIDE]
  if (override !== undefined && override.length > 0) {
    app.setPath('userData', override)
    // A packaged harness must not write into the developer's real log folder.
    app.setPath('logs', join(override, 'logs'))
  } else {
    // A shipped build and a dev build must not share an index: a migration in
    // one would silently upgrade the other's durable tables.
    if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')}-dev`)
    if (!app.isPackaged) app.setPath('logs', join(app.getPath('userData'), 'logs'))
  }

  const userData = app.getPath('userData')
  return {
    userData,
    databaseFile: join(userData, 'index.sqlite'),
    logFile: join(app.getPath('logs'), 'main.log'),
  }
}
