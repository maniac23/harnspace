import { execFileSync } from 'node:child_process'
import { existsSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Gives a branch its own checkout with this one's dependencies linked in, so a
 * second agent can work in parallel without a second install:
 *
 *   pnpm worktree issue/123-thing
 *
 * The checkout lands beside the repo as `agent-hub-<branch>` rather than
 * inside it: vitest, eslint and the structure check walk the tree from here,
 * and a nested checkout would be walked as a second copy of the source.
 */

const NODE_MODULES = 'node_modules'
const USAGE = 'usage: pnpm worktree <branch> [base]'

const run = (): number => {
  const [branch, base = 'main'] = process.argv.slice(2)
  if (branch === undefined) {
    process.stderr.write(`${USAGE}\n`)
    return 1
  }

  const source = process.cwd()
  if (!existsSync(join(source, NODE_MODULES))) {
    process.stderr.write(`install dependencies here first: the worktree links this ${NODE_MODULES}\n`)
    return 1
  }

  const target = resolve(source, '..', `agent-hub-${branch.replaceAll('/', '-')}`)
  if (existsSync(target)) {
    process.stderr.write(`${target} already exists\n`)
    return 1
  }

  execFileSync('git', ['worktree', 'add', '-b', branch, target, base], { stdio: 'inherit' })
  symlinkSync(join(source, NODE_MODULES), join(target, NODE_MODULES))
  process.stdout.write(`${target}\n`)
  return 0
}

process.exitCode = run()
