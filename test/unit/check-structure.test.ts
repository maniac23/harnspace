import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it } from 'vitest'

import { findClassAttributeFailures, findDesignValueFailures } from '../../scripts/check-structure.mjs'

/**
 * The class-attribute rules live in `scripts/check-structure.mjs` and never had
 * a test: `TOKEN_READ` was proved with a throwaway probe that was deleted, so a
 * walker refactor could have dropped the rule silently. The walker is driven
 * through its exported seam over a fixture tree rather than by copying the
 * regexes here, so removing a rule fails this file.
 *
 * The asymmetry is the point. An arbitrary value is allowed inside the vendored
 * registry because the value is the registry's; a token read is not, because
 * the token is this repo's, and that is the case that regressed in
 * `components/ui` in practice.
 */
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const roots: string[] = []

const writeTree = (files: Record<string, string>): string => {
  const root = mkdtempSync(join(tmpdir(), 'agent-hub-structure-'))
  roots.push(root)

  for (const [path, source] of Object.entries(files)) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, source)
  }

  return root
}

const viewWithClass = (utilities: string): string => `<template>
  <div class="${utilities}" />
</template>
`

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('class-attribute rules', () => {
  it('rejects an arbitrary value in a view', () => {
    const root = writeTree({ 'views/Probe.vue': viewWithClass('tracking-[0.06em]') })

    expect(findClassAttributeFailures(root)).toEqual([
      `no arbitrary value: ${join(root, 'views/Probe.vue')}:2 — "tracking-[0.06em]" belongs in src/tokens/tokens.json`,
    ])
  })

  it('allows an arbitrary value inside the vendored registry', () => {
    const root = writeTree({ 'components/ui/progress-bar.vue': viewWithClass('tracking-[0.06em]') })

    expect(findClassAttributeFailures(root)).toEqual([])
  })

  it('rejects a token read in a view', () => {
    const root = writeTree({ 'views/Probe.vue': viewWithClass('h-(--ds-space-1)') })

    expect(findClassAttributeFailures(root)).toEqual([
      `no token read: ${join(root, 'views/Probe.vue')}:2 — "h-(--ds-space-1)" names a variable; map it in theme.css`,
    ])
  })

  it('rejects a token read inside the vendored registry', () => {
    const root = writeTree({ 'components/ui/progress-bar.vue': viewWithClass('h-(--ds-space-1)') })

    expect(findClassAttributeFailures(root)).toEqual([
      `no token read: ${join(root, 'components/ui/progress-bar.vue')}:2 — "h-(--ds-space-1)" names a variable; map it in theme.css`,
    ])
  })

  it('finds nothing in a clean tree', () => {
    const root = writeTree({
      'views/Probe.vue': viewWithClass('h-4 tracking-wider'),
      'components/ui/progress-bar.vue': viewWithClass('tracking-[0.06em]'),
    })

    expect(findClassAttributeFailures(root)).toEqual([])
  })
})

describe('DESIGN.md no-value rule', () => {
  it('rejects concrete colour, size and motion values', () => {
    const source = 'Card uses #FFFFFF, rgb(0 0 0 / 50%), inset 16 px, a 200ms transition, and a 500/40 spring.\n'

    expect(findDesignValueFailures(source)).toEqual([
      'no concrete value: docs/design/DESIGN.md:1 — "#FFFFFF" belongs in src/tokens/tokens.json',
      'no concrete value: docs/design/DESIGN.md:1 — "rgb(0 0 0 / 50%)" belongs in src/tokens/tokens.json',
      'no concrete value: docs/design/DESIGN.md:1 — "16 px" belongs in src/tokens/tokens.json',
      'no concrete value: docs/design/DESIGN.md:1 — "200ms" belongs in src/tokens/tokens.json',
      'no concrete value: docs/design/DESIGN.md:1 — "500/40" belongs in src/tokens/tokens.json',
    ])
  })

  it('allows token names, roles, and token-source links', () => {
    const source = [
      'Spacing uses `space.5`; generated Tailwind uses `px-5`.',
      'Every value lives in [`src/tokens/tokens.json`](../../src/tokens/tokens.json).',
      'Colour is `accent`; background is `surface`; radius is `card`.',
    ].join('\n')

    expect(findDesignValueFailures(source)).toEqual([])
  })
})

describe('the entry point', () => {
  it('exits 0 on the real tree', () => {
    const result = spawnSync(process.execPath, ['scripts/check-structure.mjs'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })

    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
  })
})
