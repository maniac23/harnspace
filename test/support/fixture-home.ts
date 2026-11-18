import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { createHomeRoot, type HomeRoot } from '../../src/main/paths'

/**
 * A throwaway home tree for a test that needs real files. Everything a scan or
 * a write would touch — `.claude/skills`, `.agents/skills`, the agents' config
 * files — is created under this root, so no test can reach a real agent
 * directory (`docs/product/plan.md`, R3).
 */
export interface FixtureHome {
  /** Absolute path of the temporary tree. */
  readonly root: string
  readonly home: HomeRoot
  /** Absolute path for a home-relative path, inside the tree. */
  path(relative: string): string
  /** Write a file into the tree, creating its parent directories. */
  write(relative: string, content: string): string
  /** Remove the tree; safe to call twice. */
  dispose(): void
}

export const createFixtureHome = (): FixtureHome => {
  const root = mkdtempSync(join(tmpdir(), 'agent-hub-home-'))
  const home = createHomeRoot(root)

  const path = (relative: string): string => home.resolve(relative)

  return {
    root,
    home,
    path,
    write: (relative, content) => {
      const target = path(relative)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, content)
      return target
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  }
}
