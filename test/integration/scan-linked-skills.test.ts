import { mkdirSync, symlinkSync } from 'node:fs'
import { dirname } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import type { AgentId } from '../../src/shared/agents'
import type { ScanResult } from '../../src/shared/scan'
import { scan } from '../../src/main/scan/scan'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * A skill entry may be a link. `docs/adr/0021` and `discovery.md` make it read
 * through wherever it points, while a link that resolves nowhere is Broken
 * under `unresolvable-symlink`. Every path is inside a fixture home.
 */

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  fixtures.push(fixture)
  return fixture
}

const link = (fixture: FixtureHome, from: string, to: string): void => {
  const path = fixture.home.resolve(from)
  mkdirSync(dirname(path), { recursive: true })
  symlinkSync(fixture.home.resolve(to), path)
}

const relativeLink = (fixture: FixtureHome, from: string, target: string): void => {
  const path = fixture.home.resolve(from)
  mkdirSync(dirname(path), { recursive: true })
  symlinkSync(target, path)
}

const scanFixture = (fixture: FixtureHome, selection: readonly AgentId[] = ['claude-code']): ScanResult =>
  scan({
    home: fixture.home,
    selection,
    baseline: [],
    generation: 1,
    now: () => new Date('2026-12-14T10:00:00.000Z'),
  })

const skillMd = (name: string): string => `---\nname: ${name}\ndescription: A linked skill.\n---\n\n# ${name}\n`

const skill = (result: ScanResult, agentId: AgentId, name: string) =>
  result.installations.find(
    (installation) => installation.kind === 'skill' && installation.agentId === agentId && installation.name === name,
  )

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('a linked skill entry', () => {
  it('reads a top-level link to a folder outside the source as the referent, Detected', () => {
    const fixture = fixtureHome()
    fixture.write('.agents/skills/pdf/SKILL.md', skillMd('pdf'))
    fixture.write('.agents/skills/pdf/reference.md', '# Reference\n')
    link(fixture, '.claude/skills/pdf', '.agents/skills/pdf')

    const result = scanFixture(fixture)

    expect(skill(result, 'claude-code', 'pdf')).toMatchObject({
      status: 'detected',
      resourcePath: '~/.claude/skills/pdf',
      resolvedPath: fixture.home.resolve('.claude/skills/pdf'),
      linkTarget: '~/.agents/skills/pdf',
    })
    expect(skill(result, 'claude-code', 'pdf')?.problem).toBeUndefined()
    expect(result.problems).toEqual([])
    expect(result.resources).toEqual([
      expect.objectContaining({
        path: '~/.claude/skills/pdf',
        linkTarget: '~/.agents/skills/pdf',
        files: [
          { path: '~/.claude/skills/pdf/SKILL.md', size: expect.any(Number) },
          { path: '~/.claude/skills/pdf/reference.md', size: expect.any(Number) },
        ],
      }),
    ])
  })

  it('reports a missing target and a loop as Broken rows under unresolvable-symlink', () => {
    const fixture = fixtureHome()
    link(fixture, '.claude/skills/gone', '.agents/skills/missing')
    link(fixture, '.claude/skills/loop', '.claude/skills/loop')

    const result = scanFixture(fixture)

    expect(skill(result, 'claude-code', 'gone')).toMatchObject({
      status: 'broken',
      resourcePath: '~/.claude/skills/gone',
      linkTarget: '~/.agents/skills/missing',
      problem: { code: 'unresolvable-symlink', severity: 'resource-broken', path: '~/.claude/skills/gone' },
    })
    expect(skill(result, 'claude-code', 'loop')).toMatchObject({
      status: 'broken',
      resourcePath: '~/.claude/skills/loop',
      linkTarget: '~/.claude/skills/loop',
      problem: { code: 'unresolvable-symlink', severity: 'resource-broken', path: '~/.claude/skills/loop' },
    })
    expect(result.resources.map((resource) => resource.files)).toEqual([[], []])
  })

  it('makes a skill Broken when a link inside it resolves nowhere', () => {
    const fixture = fixtureHome()
    fixture.write('.claude/skills/deploy/SKILL.md', skillMd('deploy'))
    link(fixture, '.claude/skills/deploy/broken', '.claude/skills/missing')

    const result = scanFixture(fixture)

    expect(skill(result, 'claude-code', 'deploy')).toMatchObject({
      status: 'broken',
      problem: {
        code: 'unresolvable-symlink',
        severity: 'resource-broken',
        path: '~/.claude/skills/deploy/broken',
      },
    })
  })

  it('judges an inner link against the referent, so the linked and direct rows agree', () => {
    const fixture = fixtureHome()
    fixture.write('.codex/.keep', '')
    fixture.write('.agents/skills/pdf/SKILL.md', skillMd('pdf'))
    fixture.write('.agents/outside.txt', 'outside\n')
    relativeLink(fixture, '.agents/skills/pdf/escape', '../../outside.txt')
    link(fixture, '.claude/skills/pdf', '.agents/skills/pdf')

    const result = scanFixture(fixture, ['claude-code', 'codex'])
    const linked = skill(result, 'claude-code', 'pdf')
    const direct = skill(result, 'codex', 'pdf')

    expect(linked).toMatchObject({
      status: 'broken',
      problem: { code: 'escaping-symlink', path: '~/.claude/skills/pdf/escape' },
    })
    expect(direct).toMatchObject({
      status: 'broken',
      problem: { code: 'escaping-symlink', path: '~/.agents/skills/pdf/escape' },
    })
  })

  it('reports missing and looping folder links in OpenCode’s source as Broken rows', () => {
    const fixture = fixtureHome()
    fixture.write('.config/opencode/.keep', '')
    relativeLink(fixture, '.config/opencode/skills/loop', '.')
    link(fixture, '.config/opencode/skills/gone', '.agents/missing')

    const result = scanFixture(fixture, ['opencode'])
    const row = (name: string) =>
      result.installations.find(
        (installation) =>
          installation.agentId === 'opencode' &&
          installation.sourceId === 'skills-native' &&
          installation.name === name,
      )

    expect(row('loop')).toMatchObject({
      status: 'broken',
      resourcePath: '~/.config/opencode/skills/loop',
      linkTarget: '~/.config/opencode/skills',
      problem: { code: 'unresolvable-symlink', severity: 'resource-broken' },
    })
    expect(row('gone')).toMatchObject({
      status: 'broken',
      resourcePath: '~/.config/opencode/skills/gone',
      linkTarget: '~/.agents/missing',
      problem: { code: 'unresolvable-symlink', severity: 'resource-broken' },
    })
    expect(result.resources.map((resource) => resource.files)).toEqual([[], []])
  })

  it('reads a nested folder link and a linked flat file in OpenCode’s own folder', () => {
    const fixture = fixtureHome()
    fixture.write('.config/opencode/.keep', '')
    fixture.write('.agents/groups/team/deploy/SKILL.md', skillMd('deploy'))
    fixture.write('.agents/flat/tool.md', skillMd('tool'))
    link(fixture, '.config/opencode/skills/group', '.agents/groups/team')
    link(fixture, '.config/opencode/skills/tool.md', '.agents/flat/tool.md')
    link(fixture, '.agents/groups/team/broken', '.agents/missing')

    const result = scanFixture(fixture, ['opencode'])
    const nested = result.installations.find(
      (installation) =>
        installation.agentId === 'opencode' &&
        installation.sourceId === 'skills-native' &&
        installation.name === 'deploy',
    )
    const flat = result.installations.find(
      (installation) =>
        installation.agentId === 'opencode' &&
        installation.sourceId === 'skills-native' &&
        installation.name === 'tool',
    )

    expect(nested).toMatchObject({
      status: 'detected',
      resourcePath: '~/.config/opencode/skills/group/deploy',
      linkTarget: '~/.agents/groups/team/deploy',
    })
    expect(flat).toMatchObject({
      status: 'detected',
      resourcePath: '~/.config/opencode/skills/tool.md',
      linkTarget: '~/.agents/flat/tool.md',
    })
    expect(result.problems).toEqual([
      expect.objectContaining({
        code: 'unresolvable-symlink',
        path: '~/.config/opencode/skills/group/broken',
      }),
    ])
  })

  it('keeps every link to one folder as its own OpenCode Installation', () => {
    const fixture = fixtureHome()
    fixture.write('.config/opencode/.keep', '')
    fixture.write('.agents/shared/SKILL.md', skillMd('deploy'))
    link(fixture, '.config/opencode/skills/a', '.agents/shared')
    link(fixture, '.config/opencode/skills/b', '.agents/shared')

    const result = scanFixture(fixture, ['opencode'])
    const rows = result.installations.filter(
      (installation) =>
        installation.agentId === 'opencode' &&
        installation.sourceId === 'skills-native' &&
        installation.name === 'deploy',
    )

    expect(rows.map((installation) => installation.resourcePath).sort()).toEqual([
      '~/.config/opencode/skills/a',
      '~/.config/opencode/skills/b',
    ])
    expect(rows.map((installation) => installation.linkTarget)).toEqual(['~/.agents/shared', '~/.agents/shared'])
  })
})
