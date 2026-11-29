#!/usr/bin/env node
// Mechanical repo rules that ESLint cannot express: one folder per component,
// no `index.ts` barrel, every dependency pinned to an exact version, no
// arbitrary Tailwind value outside the vendored registry, no token read in
// a class attribute, and no concrete value in `DESIGN.md`. Run by `pnpm lint`,
// so the pre-commit hook and CI get it for free.
//
// A barrel is cheap to add and invisible in review; a case-only folder rename
// that git records wrongly checks out as two directories on Linux; a caret
// version looks harmless and installs differently next week; `tracking-[0.06em]`
// reads like a value but is a second source of truth beside tokens.json;
// `h-(--ds-space-1)` reads like a token while skipping the file that maps it;
// and a pixel value in `DESIGN.md` contradicts its no-value rule. All six are
// mechanical, so all six are checked here rather than trusted to a reviewer.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const COMPONENTS = 'src/renderer/src/components'
const RENDERER = 'src/renderer/src'
const BARREL = /^index\.(ts|js|vue)$/
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const ARBITRARY_UTILITY = /[a-z][a-z0-9-]*-\[[^\]]+\]/g
const TOKEN_READ = /[a-z][a-z0-9-]*-\(--[a-z0-9-]+\)/g
const CLASS_ATTRIBUTE = /\s:?class="([^"]*)"/g
const DESIGN = 'docs/design/DESIGN.md'
const CONCRETE_COLOUR =
  /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?:[^()]|\([^)]*\))*\)/gi
const CONCRETE_SIZE =
  /(?<![\w.-])-?(?:\d+(?:\.\d*)?|\.\d+)\s*(?:vmax|vmin|rem|rlh|svw|svh|lvw|lvh|dvw|dvh|px|em|ex|ch|cap|ic|lh|vw|vh|vi|vb|cm|mm|in|pt|pc|fr|deg|grad|rad|turn|ms|s|%)(?![\w-])/gi
const CONCRETE_MOTION = /\b\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?\b/g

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

/**
 * Two rules read class attributes, and each names its own failure.
 *
 * `DESIGN.md`: values live in `tokens.json` and nowhere else. A Tailwind
 * arbitrary value is a value restated in a class attribute, where no test and
 * no token change can reach it. Vendored registry components are excluded:
 * their arbitrary values are the registry's, not this repo's.
 *
 * `components.md`: a token is reached through `theme.css`, so a class names a
 * utility rather than spelling the variable. `h-(--ds-space-1)` compiles like
 * any token-mapped step and reads like one, which is why it survives review;
 * the registry exemption does not cover it, because the token it names is this
 * repo's, not the registry's.
 */
const CLASS_RULES = [
  {
    pattern: ARBITRARY_UTILITY,
    vendoredExempt: true,
    failure: (path, line, utility) =>
      `no arbitrary value: ${path}:${line} — "${utility}" belongs in src/tokens/tokens.json`,
  },
  {
    pattern: TOKEN_READ,
    vendoredExempt: false,
    failure: (path, line, utility) =>
      `no token read: ${path}:${line} — "${utility}" names a variable; map it in theme.css`,
  },
]

/**
 * Walks `root` for class attributes and returns every failure the rules name.
 *
 * The vendored registry is the `components/ui` subtree of `root`: production
 * passes the renderer, a test passes a fixture tree. Findings are returned
 * rather than printed so `process.exit` stays in `main`.
 */
export const findClassAttributeFailures = (root) => {
  const vendoredRoot = join(root, 'components', 'ui')
  const found = []

  const visit = (directory, vendored = false) => {
    for (const entry of readdirSync(directory)) {
      const path = join(directory, entry)
      const stats = statSync(path)

      if (stats.isDirectory()) {
        visit(path, vendored || path === vendoredRoot)
        continue
      }
      if (!entry.endsWith('.vue')) continue

      const source = readFileSync(path, 'utf8')
      for (const attribute of source.matchAll(CLASS_ATTRIBUTE)) {
        const line = source.slice(0, attribute.index + attribute[0].indexOf(attribute[1])).split('\n').length

        for (const rule of CLASS_RULES) {
          if (vendored && rule.vendoredExempt) continue
          for (const utility of attribute[1].matchAll(rule.pattern)) {
            found.push(rule.failure(path, line, utility[0]))
          }
        }
      }
    }
  }

  visit(root)
  return found
}

/**
 * `DESIGN.md` names roles, never values: concrete colours, sizes and motion
 * belong in `tokens.json`. Token names such as `space.5`, `px-5`, or `accent`
 * stay valid. A colour function is reported whole, not again as its `%` stop.
 */
export const findDesignValueFailures = (source) => {
  const found = []
  const patterns = [CONCRETE_COLOUR, CONCRETE_SIZE, CONCRETE_MOTION]

  for (const [index, line] of source.split('\n').entries()) {
    const covered = []

    for (const pattern of patterns) {
      for (const match of line.matchAll(pattern)) {
        const start = match.index
        const end = start + match[0].length
        if (covered.some(([from, to]) => start < to && end > from)) continue

        covered.push([start, end])
        found.push(`no concrete value: ${DESIGN}:${index + 1} — "${match[0]}" belongs in src/tokens/tokens.json`)
      }
    }
  }

  return found
}

const main = () => {
  walk(COMPONENTS)
  checkDependencyPins()
  failures.push(...findClassAttributeFailures(RENDERER))
  failures.push(...findDesignValueFailures(readFileSync(DESIGN, 'utf8')))

  if (failures.length > 0) {
    console.error(`structure:\n  ${failures.join('\n  ')}`)
    process.exit(1)
  }

  console.log(
    `structure: ${COMPONENTS} is clean, no arbitrary values outside components/ui, no token reads in class attributes, no concrete values in ${DESIGN}, and every dependency is pinned`,
  )
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main()
}
