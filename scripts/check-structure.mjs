#!/usr/bin/env node
// Mechanical repo rules that ESLint cannot express: one folder per component,
// no `index.ts` barrel, every dependency pinned to an exact version, and no
// arbitrary Tailwind value outside the vendored registry. Run by `pnpm lint`,
// so the pre-commit hook and CI get it for free.
//
// A barrel is cheap to add and invisible in review; a case-only folder rename
// that git records wrongly checks out as two directories on Linux; a caret
// version looks harmless and installs differently next week; `tracking-[0.06em]`
// reads like a value but is a second source of truth beside tokens.json. All
// four are mechanical, so all four are checked here rather than trusted to a
// reviewer.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const COMPONENTS = 'src/renderer/src/components'
const RENDERER = 'src/renderer/src'
const VENDORED_UI = join(RENDERER, 'components', 'ui')
const BARREL = /^index\.(ts|js|vue)$/
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const ARBITRARY_UTILITY = /[a-z][a-z0-9-]*-\[[^\]]+\]/g
const CLASS_ATTRIBUTE = /\s:?class="([^"]*)"/g

const failures = []

/**
 * The whole tree pins concrete versions; a caret here is invisible until two
 * installs disagree. `package.json` is the one environment file where a range
 * looks harmless, so it is checked rather than trusted to review.
 */
const checkDependencyPins = () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
  for (const field of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(manifest[field] ?? {})) {
      if (typeof version !== 'string' || !EXACT_VERSION.test(version)) {
        failures.push(`exact dependency: ${field}.${name} is "${version}"; pin x.y.z`)
      }
    }
  }
}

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
checkDependencyPins()

/**
 * `visual-language.md`: values live in `tokens.json` and nowhere else. A
 * Tailwind arbitrary value is a value restated in a class attribute, where no
 * test and no token change can reach it. Vendored registry components are
 * excluded: their arbitrary values are the registry's, not this repo's.
 */
const checkArbitraryValues = (directory) => {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    const stats = statSync(path)

    if (stats.isDirectory()) {
      if (path !== VENDORED_UI) checkArbitraryValues(path)
      continue
    }
    if (!entry.endsWith('.vue')) continue

    const source = readFileSync(path, 'utf8')
    for (const attribute of source.matchAll(CLASS_ATTRIBUTE)) {
      for (const utility of attribute[1].matchAll(ARBITRARY_UTILITY)) {
        const line = source.slice(0, attribute.index + attribute[0].indexOf(attribute[1])).split('\n').length
        failures.push(`no arbitrary value: ${path}:${line} — "${utility[0]}" belongs in docs/design/tokens.json`)
      }
    }
  }
}

checkArbitraryValues(RENDERER)

if (failures.length > 0) {
  console.error(`structure:\n  ${failures.join('\n  ')}`)
  process.exit(1)
}

console.log(
  `structure: ${COMPONENTS} is clean, no arbitrary values outside components/ui, and every dependency is pinned`,
)
