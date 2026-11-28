import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it } from 'vitest'

import { findClassAttributeFailures } from '../../scripts/check-structure.mjs'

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
