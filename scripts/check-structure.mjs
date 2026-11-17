#!/usr/bin/env node
// Shape rules from ~/.config/opencode/rules/vue.md that ESLint cannot express:
// one folder per component, and no `index.ts` barrel. Run by `pnpm lint`, so the
// pre-commit hook and CI get it for free.
//
// A barrel is cheap to add and invisible in review; a case-only folder rename
// that git records wrongly checks out as two directories on Linux. Both are
// mechanical, so both are checked here rather than trusted to a reviewer.

import { readdirSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const COMPONENTS = 'src/renderer/src/components'
const BARREL = /^index\.(ts|js|vue)$/

const failures = []

const walk = (directory) => {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    const isDirectory = statSync(path).isDirectory()

    if (isDirectory) {
      walk(path)
      continue
    }

    if (BARREL.test(entry)) {
      failures.push(`no barrel: ${path} — import the .vue file by path`)
      continue
    }

    if (entry.endsWith('.vue')) {
      const folder = basename(dirname(path))
      const expected = basename(entry, '.vue')
      if (folder !== expected) {
        failures.push(`folder per component: ${path} — expected a folder named ${expected}/`)
      }
    }
  }
}

walk(COMPONENTS)

if (failures.length > 0) {
  console.error(`component shape:\n  ${failures.join('\n  ')}`)
  process.exit(1)
}

console.log(`component shape: ${COMPONENTS} is clean`)
