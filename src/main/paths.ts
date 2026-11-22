import { homedir } from 'node:os'
import { isAbsolute, join, resolve as resolvePath, sep } from 'node:path'

/**
 * The one place a real home directory is read. Every path the app resolves for
 * an agent goes through a `HomeRoot`, so a test can point the whole app at a
 * fixture and no code can drift back to the developer's own agent directories
 * (`docs/product/plan.md`, R3). A lint rule and an import-graph test keep this
 * file the only entry point.
 *
 * This module stays free of Electron so a fixture home can be built in a plain
 * Node test; the launch-only half lives in `app-paths.ts`.
 */
export interface HomeRoot {
  readonly root: string
  /** Resolve a home-relative path; refuses absolute input and `..` escapes. */
  resolve(relative: string): string
  /** Whether an absolute path lies at or below the root. Lexical: it does not
   * follow a symlink out of the root, which the write path's own checks own. */
  isWithin(path: string): boolean
}

/**
 * Test harnesses point the whole app at a temporary home tree. This is what the
 * architecture documents' "`HOME` overridden" test recipe resolves to in the
 * app: `test/setup.ts` points `HOME` at a throwaway tree and every test that
 * needs the app's own root must set this, because there is no fallback.
 */
export const HOME_ROOT_OVERRIDE = 'AGENT_HUB_HOME'

/** Vitest sets this in the process it runs tests in. */
export const TEST_RUN_MARKER = 'VITEST'

/** Test harnesses point the whole app's data at a temporary directory. */
const DATA_DIR_OVERRIDE = 'AGENT_HUB_DATA_DIR'

/** The launch's data-directory override, or undefined when the real one is used. */
export const resolveDataDirOverride = (env: NodeJS.ProcessEnv = process.env): string | undefined => {
  const override = env[DATA_DIR_OVERRIDE]
  return override !== undefined && override.length > 0 ? override : undefined
}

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
 * The development build's `userData` directory, resolved from the injected home
 * root. `app-paths.ts` asks Electron for the same directory at launch; the
 * headless write harness has no ready app, so both derive it here instead of by
 * coincidence.
 */
export const devUserDataDir = (home: HomeRoot): string =>
  join(home.root, 'Library', 'Application Support', 'Agent Hub-dev')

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
