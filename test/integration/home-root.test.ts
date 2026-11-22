import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  createHomeRoot,
  devUserDataDir,
  HOME_ROOT_OVERRIDE,
  resolveDataDirOverride,
  resolveHomeRoot,
  TEST_RUN_MARKER,
} from '../../src/main/paths'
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

    expect(home.isWithin('/Users/fixture/.agents/skills/deploy')).toBe(true)
    expect(home.isWithin('/Users/fixture-other/skills')).toBe(false)
    expect(() => home.isWithin('.agents/skills')).toThrow(/absolute/)
  })

  it('performs a write through the root that lands inside the temporary tree', () => {
    const fixture = fixtureHome()

    const target = fixture.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')

    expect(fixture.home.isWithin(target)).toBe(true)
    expect(existsSync(join(fixture.root, '.claude/skills/deploy/SKILL.md'))).toBe(true)
    expect(readFileSync(target, 'utf8')).toContain('name: deploy')
    // Both the tree and the leaf it wrote are under the OS temporary directory,
    // so the file did not land in the home the suite runs in.
    const temporary = realpathSync(tmpdir())
    expect(realpathSync(fixture.root).startsWith(temporary)).toBe(true)
    expect(realpathSync(target).startsWith(temporary)).toBe(true)
  })

  it('takes the root from the override and never falls back under test', () => {
    const fixture = fixtureHome()

    expect(resolveHomeRoot({ [HOME_ROOT_OVERRIDE]: fixture.root }).root).toBe(fixture.root)
    expect(resolveHomeRoot({ [HOME_ROOT_OVERRIDE]: fixture.root, [TEST_RUN_MARKER]: 'true' }).root).toBe(fixture.root)
    expect(() => resolveHomeRoot({ [TEST_RUN_MARKER]: 'true' })).toThrow(
      new RegExp(`${HOME_ROOT_OVERRIDE} is required under test`),
    )
    // The suite's own environment: no override, the test marker set by vitest.
    expect(() => resolveHomeRoot()).toThrow(/required under test/)
  })

  it('takes the data directory override only when it names something', () => {
    expect(resolveDataDirOverride({ AGENT_HUB_DATA_DIR: '/tmp/agent-hub-data' })).toBe('/tmp/agent-hub-data')
    expect(resolveDataDirOverride({ AGENT_HUB_DATA_DIR: '' })).toBeUndefined()
    expect(resolveDataDirOverride({})).toBeUndefined()
  })

  it('derives the development data directory from the product name', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      productName: string
    }
    const home = createHomeRoot('/Users/fixture')

    // The harness has no ready Electron app, so it resolves this path itself;
    // the product name stays one fact, read from the manifest here.
    expect(devUserDataDir(home)).toBe(`/Users/fixture/Library/Application Support/${manifest.productName}-dev`)
  })
})
