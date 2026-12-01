import { chmodSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createCompositionFixture, logEvents } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `diagnostics.md`'s per-problem scan detail at its real call sites. A pass
 * that hits an unreadable source, a truncated listing and broken resources
 * writes one error per unreadable source, at most twenty problem lines and one
 * omission count — enough for a snapshot to reconstruct the pass without
 * writing the whole ScanResult.
 */

const fixtures: FixtureHome[] = []

const chmodTree = (root: string, mode: number): void => {
  for (const entry of readdirSync(root)) {
    const path = join(root, entry)
    if (statSync(path).isDirectory()) chmodTree(path, mode)
  }
  chmodSync(root, mode)
}

const restoreTree = (root: string): void => {
  chmodSync(root, 0o755)
  for (const entry of readdirSync(root)) {
    const path = join(root, entry)
    if (statSync(path).isDirectory()) restoreTree(path)
    else chmodSync(path, 0o644)
  }
}

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  fixtures.push(fixture)

  // A truncated listing: twenty-five entries against a cap of twenty, and every
  // listed entry is a Broken skill, so the cap and its omission both trip.
  for (let index = 0; index < 25; index += 1) {
    fixture.write(`.claude/skills/bad-${index}/SKILL.md`, `---\nname: bad-${index}\ndescription: "unterminated\n---\n`)
  }

  // A source error on another selected agent: Codex's neutral skills exist but
  // cannot be listed.
  fixture.write('.codex/.keep', '')
  fixture.write('.agents/skills/.keep', '')
  chmodTree(fixture.home.resolve('.agents/skills'), 0o000)

  return fixture
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) {
    restoreTree(fixture.home.resolve('.agents/skills'))
    fixture.dispose()
  }
})

describe('the scan log lines', () => {
  it('names a source error, caps the problem detail and reports the omission', () => {
    const home = fixtureHome()
    const composition = createCompositionFixture('agent-hub-scan-log-', {
      home,
      caps: { maxEntries: 20, maxFiles: 5_000, maxFileBytes: 1024 * 1024 },
    })

    composition.open()

    const events = logEvents(composition.logFile)
    const sourceError = events.find((event) => event.event === 'scan-source-error')
    const problems = events.filter((event) => event.event === 'scan-problem')
    const truncated = events.find((event) => event.event === 'scan-problems-truncated')

    expect(events.some((event) => event.event === 'scan-complete')).toBe(true)
    expect(sourceError).toMatchObject({
      level: 'error',
      agent: 'codex',
      source: 'skills-native',
      code: 'source-unreadable',
    })
    expect(problems).toHaveLength(20)
    expect(problems.map((problem) => problem.code)).toEqual(
      expect.arrayContaining(['truncated-listing', 'parse-error']),
    )
    expect(problems.every((problem) => String(problem.path).startsWith('~/'))).toBe(true)
    expect(truncated).toMatchObject({ level: 'warn', omitted: 2 })

    composition.dispose()
  })
})
