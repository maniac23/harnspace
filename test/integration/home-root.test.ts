import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createHomeRoot, resolveHomeRoot } from '../../src/main/paths'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  fixtures.push(fixture)
  return fixture
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the home root', () => {
  it('resolves a home-relative path inside the injected root', () => {
    const home = createHomeRoot('/Users/fixture')

    expect(home.resolve('.agents/skills/deploy')).toBe('/Users/fixture/.agents/skills/deploy')
  })

  it('refuses an absolute path and a traversal out of the root', () => {
    const home = createHomeRoot('/Users/fixture')

    expect(() => home.resolve('/etc/passwd')).toThrow(/not home-relative/)
    expect(() => home.resolve('../../etc/passwd')).toThrow(/escapes the home root/)
  })

  it('only answers containment for an absolute path', () => {
    const home = createHomeRoot('/Users/fixture')

    expect(home.contains('/Users/fixture/.agents/skills/deploy')).toBe(true)
    expect(home.contains('/Users/fixture-other/skills')).toBe(false)
    expect(() => home.contains('.agents/skills')).toThrow(/absolute/)
  })

  it('performs a write through the root that lands inside the temporary tree', () => {
    const fixture = fixtureHome()
    const target = fixture.home.resolve('.claude/skills/deploy/SKILL.md')

    mkdirSync(join(target, '..'), { recursive: true })
    writeFileSync(target, '---\nname: deploy\n---\n')

    expect(fixture.home.contains(target)).toBe(true)
    expect(existsSync(join(fixture.root, '.claude/skills/deploy/SKILL.md'))).toBe(true)
    expect(readFileSync(target, 'utf8')).toContain('name: deploy')
    // The tree is under the OS temporary directory, not the home the suite runs in.
    expect(realpathSync(fixture.root).startsWith(realpathSync(tmpdir()))).toBe(true)
  })

  it('takes the root from the override and never falls back under test', () => {
    const previous = process.env.AGENT_HUB_HOME
    const fixture = fixtureHome()

    try {
      process.env.AGENT_HUB_HOME = fixture.root
      expect(resolveHomeRoot().root).toBe(fixture.root)

      delete process.env.AGENT_HUB_HOME
      expect(() => resolveHomeRoot()).toThrow(/AGENT_HUB_HOME is required under test/)
    } finally {
      process.env.AGENT_HUB_HOME = previous
    }
  })
})
