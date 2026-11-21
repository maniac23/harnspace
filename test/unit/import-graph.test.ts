import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * The mechanical half of R3. A lint rule catches the usual spellings, but a
 * selector can be dodged by a re-export; walking the actual source cannot.
 * `paths.ts` is the one module allowed to turn the real home into a path, and
 * everything else must be handed a `HomeRoot`. Copying `process.env` into an
 * alias first is out of reach of both fences — no module needs an environment
 * for a path, so that case is left to review rather than pretended away.
 */
const OWNER = 'src/main/paths.ts'

/** Allowed because they are the fence itself, not a reader of the home. */
const FENCES = new Set([OWNER, 'test/setup.ts', 'test/unit/import-graph.test.ts', 'eslint.config.mjs'])

const IGNORED_DIRECTORIES = new Set([
  '.git',
  '.husky',
  'dist',
  'docs',
  'drizzle',
  'node_modules',
  'out',
  'playwright-report',
  'test-results',
])

const SCANNED_FILE = /\.(?:ts|mts|mjs|js|vue)$/

const REAL_HOME_APIS = [
  { name: 'the home directory', pattern: /\bhomedir\b/ },
  { name: 'HOME', pattern: /\bHOME\b/ },
  { name: "app.getPath('home')", pattern: /getPath\(\s*['"]home['"]\s*\)/ },
]

const listFiles = (directory: string): string[] =>
  readdirSync(directory)
    .sort()
    .flatMap((entry) => {
      const path = join(directory, entry)
      if (statSync(path).isDirectory()) return IGNORED_DIRECTORIES.has(entry) ? [] : listFiles(path)
      return SCANNED_FILE.test(entry) ? [relative(process.cwd(), path)] : []
    })

const readSource = (): { file: string; lines: string[] }[] =>
  listFiles('.').map((file) => ({ file, lines: readFileSync(file, 'utf8').split('\n') }))

describe('the real-home ban', () => {
  it('keeps the fixture-home path module loadable without Electron', () => {
    // Electron's index auto-downloads its binary when the module is required
    // without one. Parallel test workers then race on the same `Electron.app`,
    // which is exactly how a plain scan test failed on CI. The pure half must
    // not import it; only `app-paths.ts` may.
    const source = readFileSync(join(process.cwd(), OWNER), 'utf8')
    expect(source).not.toMatch(/from ['"]electron['"]/)
  })

  it('finds no real-home API outside the module that owns the root', () => {
    const offenders: string[] = []
    const sources = readSource()

    // A walk that found nothing would report a clean tree, which is the one way
    // this test could pass without checking anything.
    expect(sources.map(({ file }) => file)).toContain(OWNER)

    for (const { file, lines } of sources) {
      if (FENCES.has(file)) continue
      lines.forEach((line, index) => {
        for (const { name, pattern } of REAL_HOME_APIS) {
          if (pattern.test(line)) offenders.push(`${file}:${index + 1} reads ${name}; resolve it through a HomeRoot`)
        }
      })
    }

    expect(offenders).toEqual([])
  })
})
