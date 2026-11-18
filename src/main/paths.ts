import { homedir } from 'node:os'
import { isAbsolute, join, resolve as resolvePath, sep } from 'node:path'

import { app } from 'electron'

/**
 * The one place a real home directory is read. Every path the app resolves for
 * an agent goes through a `HomeRoot`, so a test can point the whole app at a
 * fixture and no code can drift back to the developer's own agent directories
 * (`docs/product/plan.md`, R3). A lint rule and an import-graph test keep this
 * file the only entry point.
 */
export interface HomeRoot {
  readonly root: string
  /** Resolve a home-relative path; refuses absolute input and `..` escapes. */
  resolve(relative: string): string
  /** Whether an absolute path lies at or below the root. Lexical: it does not
   * follow a symlink out of the root, which the write path's own checks own. */
  isWithin(path: string): boolean
}

export interface AppPaths {
  readonly userData: string
  readonly databaseFile: string
  readonly logFile: string
  /**
   * The agent tree every scan and write resolves against, not the app's data.
   * Unlike the rest of `AppPaths`, this half needs no Electron: tests build one
   * with `createHomeRoot`. `resolveAppPaths` itself reads `app`, so it belongs
   * to the launch and not to a unit test.
   */
  readonly home: HomeRoot
}

/** Test harnesses point the whole app at a temporary data directory. */
const DATA_DIR_OVERRIDE = 'AGENT_HUB_DATA_DIR'

/**
 * Test harnesses point the whole app at a temporary home tree. This is what the
 * architecture documents' "`HOME` overridden" test recipe resolves to in the
 * app: `test/setup.ts` points `HOME` at a throwaway tree and every test that
 * needs the app's own root must set this, because there is no fallback.
 */
export const HOME_ROOT_OVERRIDE = 'AGENT_HUB_HOME'

/** Vitest sets this in the process it runs tests in. */
export const TEST_RUN_MARKER = 'VITEST'

const isOutside = (candidate: string, root: string): boolean =>
  candidate !== root && !candidate.startsWith(`${root}${sep}`)

/**
 * A root is injected, never discovered: the caller decides whether it is the
 * user's home or a fixture, and `resolve` cannot leave whatever it was given.
 */
export const createHomeRoot = (root: string): HomeRoot => {
  if (!isAbsolute(root)) throw new Error(`home root must be absolute: ${root}`)
  const base = root.endsWith(sep) ? root.slice(0, -sep.length) : root

  return {
    root: base,
    resolve: (relative) => {
      if (isAbsolute(relative)) throw new Error(`not home-relative: ${relative}`)
      const resolved = resolvePath(base, relative)
      if (isOutside(resolved, base)) throw new Error(`escapes the home root: ${relative}`)
      return resolved
    },
    isWithin: (path) => {
      if (!isAbsolute(path)) throw new Error(`not an absolute path: ${path}`)
      return !isOutside(resolvePath(path), base)
    },
  }
}

/**
 * The home root for a launch. Under test the override is required, because a
 * missing fixture must fail the suite rather than quietly read the real home.
 * The environment is a parameter so a test can prove both branches without
 * mutating the process it shares with the rest of the suite.
 */
export const resolveHomeRoot = (env: NodeJS.ProcessEnv = process.env): HomeRoot => {
  const override = env[HOME_ROOT_OVERRIDE]
  if (override !== undefined && override.length > 0) return createHomeRoot(override)
  if (env[TEST_RUN_MARKER] !== undefined) {
    throw new Error(`${HOME_ROOT_OVERRIDE} is required under test; the real home is never a fallback`)
  }
  return createHomeRoot(homedir())
}

/**
 * The paths a launch needs before `ready`. Development gets its own `userData`
 * so a migration cannot silently upgrade the index of a shipped app, and
 * therefore its own log directory too (`docs/architecture/diagnostics.md`).
 */
export const resolveAppPaths = (): AppPaths => {
  const home = resolveHomeRoot()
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
    home,
  }
}
