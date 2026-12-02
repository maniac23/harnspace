import { chmodSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { scan } from '../../src/main/scan/scan'
import { treeHash } from '../../src/main/scan/tree-hash'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  fixtures.push(fixture)
  return fixture
}

const scanFixture = (fixture: FixtureHome, generation = 1) =>
  scan({
    home: fixture.home,
    selection: ['claude-code'],
    baseline: [],
    generation,
    now: () => new Date('2026-11-21T10:00:00.000Z'),
  })

const skill = (name: string, description: string, support?: Record<string, string>): Record<string, string> => {
  const files: Record<string, string> = {
    [`SKILL.md`]: `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`,
  }
  for (const [path, content] of Object.entries(support ?? {})) files[path] = content
  return files
}

const writeSkill = (fixture: FixtureHome, directory: string, files: Record<string, string>): void => {
  for (const [path, content] of Object.entries(files)) {
    fixture.write(`.claude/skills/${directory}/${path}`, content)
  }
}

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
    const stat = statSync(path)
    if (stat.isDirectory()) restoreTree(path)
    else chmodSync(path, 0o644)
  }
}

/** Every path, size and mtime under the tree — what a write would disturb. */
const snapshot = (root: string): string[] =>
  readdirSync(root)
    .sort()
    .flatMap((entry) => {
      const path = join(root, entry)
      const stat = statSync(path)
      if (stat.isDirectory()) return snapshot(path)
      return [`${relative(root, path)}:${stat.size}:${stat.mtimeMs}:${readFileSync(path, 'utf8')}`]
    })

afterEach(() => {
  for (const fixture of fixtures.splice(0)) {
    try {
      restoreTree(fixture.root)
    } catch {
      // A test may have removed or never changed part of the tree.
    }
    fixture.dispose()
  }
})

describe('a scan of one agent and one kind', () => {
  it('yields exactly the skills in the source, each Detected', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'deploy', skill('deploy', 'Ship a release.', { 'scripts/run.sh': '#!/bin/sh\n' }))
    writeSkill(fixture, 'review', skill('review', 'Review a diff.'))

    const result = scanFixture(fixture)

    expect(result.agents).toHaveLength(1)
    expect(result.agents[0]).toMatchObject({
      agentId: 'claude-code',
      available: true,
      kinds: { skill: 'ok' },
      counts: { skill: 2 },
    })

    expect(result.resources).toHaveLength(2)
    expect(result.resources.map((resource) => resource.name)).toEqual(['deploy', 'review'])
    expect(result.resources[0]?.description).toBe('Ship a release.')
    expect(result.resources[0]?.frontmatter).toEqual({ name: 'deploy', description: 'Ship a release.' })
    expect(result.resources[0]?.files).toEqual([
      { path: '~/.claude/skills/deploy/SKILL.md', size: expect.any(Number) },
      { path: '~/.claude/skills/deploy/scripts/run.sh', size: expect.any(Number) },
    ])
    expect(result.resources[0]?.files?.every((file) => file.size > 0)).toBe(true)

    expect(result.installations).toHaveLength(2)
    expect(result.installations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          agentId: 'claude-code',
          sourceId: 'skills-native',
          role: 'native',
          kind: 'skill',
          name: 'deploy',
          resourcePath: '~/.claude/skills/deploy',
          status: 'detected',
        }),
        expect.objectContaining({ name: 'review', status: 'detected' }),
      ]),
    )
    expect(result.problems).toEqual([])
    expect(result.counters).toMatchObject({
      sourcesRead: 1,
      sourcesAbsent: 2,
      sourcesUnreadable: 0,
      installationsProduced: 2,
      shadowed: 0,
    })
  })

  it('writes nothing, so the same tree scans identically', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'deploy', skill('deploy', 'Ship a release.'))
    const before = snapshot(fixture.root)

    const first = scanFixture(fixture)
    const second = scanFixture(fixture, 2)

    expect(snapshot(fixture.root)).toEqual(before)
    expect({
      ...second,
      generation: first.generation,
      startedAt: first.startedAt,
      completedAt: first.completedAt,
    }).toEqual(first)
  })

  it('is silent when the source does not exist', () => {
    const fixture = fixtureHome()
    fixture.write('.claude/settings.json', '{}')

    const result = scanFixture(fixture)

    expect(result.agents[0]).toMatchObject({ available: true, kinds: { skill: 'empty' }, counts: { skill: 0 } })
    expect(result.installations).toEqual([])
    expect(result.problems).toEqual([])
    expect(result.counters.sourcesAbsent).toBe(3)
  })

  it('yields a per-kind problem when the source is unreadable', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'deploy', skill('deploy', 'Ship a release.'))
    chmodTree(fixture.home.resolve('.claude/skills'), 0o000)

    const result = scanFixture(fixture)

    expect(result.agents[0]).toMatchObject({
      available: true,
      kinds: { skill: 'unreadable' },
      counts: { skill: 0 },
    })
    expect(result.installations).toEqual([])
    expect(result.problems).toEqual([
      expect.objectContaining({
        code: 'source-unreadable',
        severity: 'kind-unavailable',
        path: '~/.claude/skills',
      }),
    ])
    expect(result.counters.sourcesUnreadable).toBe(1)
  })

  it('marks a malformed SKILL.md Broken without affecting its neighbours', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'deploy', skill('deploy', 'Ship a release.'))
    writeSkill(fixture, 'broken', { 'SKILL.md': '---\nname: broken\ndescription: "unterminated\n---\n' })
    writeSkill(fixture, 'review', skill('review', 'Review a diff.'))

    const result = scanFixture(fixture)

    expect(result.agents[0]?.counts.skill).toBe(3)
    expect(result.installations).toHaveLength(3)
    expect(result.installations.map((installation) => [installation.name, installation.status])).toEqual([
      ['broken', 'broken'],
      ['deploy', 'detected'],
      ['review', 'detected'],
    ])
    expect(result.installations.find((installation) => installation.name === 'broken')?.problem).toMatchObject({
      code: 'parse-error',
      severity: 'resource-broken',
    })
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0]).toMatchObject({ code: 'parse-error', severity: 'resource-broken' })
  })

  it('marks a skill directory without SKILL.md Broken', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'hollow', { 'README.md': '# not a skill\n' })

    const result = scanFixture(fixture)

    expect(result.installations).toHaveLength(1)
    expect(result.installations[0]).toMatchObject({ name: 'hollow', status: 'broken' })
    expect(result.problems[0]).toMatchObject({ code: 'missing-manifest', severity: 'resource-broken' })
  })

  it('reads no agent outside the selection', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'deploy', skill('deploy', 'Ship a release.'))

    const result = scanFixture(fixture)
    const deselected = scan({
      home: fixture.home,
      selection: [],
      baseline: [],
      generation: 2,
    })

    expect(deselected.agents).toEqual([])
    expect(deselected.installations).toEqual([])
    expect(deselected.resources).toEqual([])
    expect(deselected.counters.filesRead).toBe(0)
    expect(result.counters.filesRead).toBeGreaterThan(0)
  })

  it('matches the managed baseline by agent and resolved path, and Finder junk does not drift it', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'deploy', skill('deploy', 'Ship a release.'))
    const hash = treeHash(fixture.home.resolve('.claude/skills/deploy'))
    expect(hash).not.toBeNull()

    const baseline = [
      {
        agentId: 'claude-code' as const,
        path: '.claude/skills/deploy',
        treeHash: hash ?? '',
        installedAt: '2026-11-12T09:14:00.000Z',
        origin: '/src/deploy',
      },
    ]
    const scanWithBaseline = () =>
      scan({
        home: fixture.home,
        selection: ['claude-code'],
        baseline,
        generation: 1,
        now: () => new Date('2026-11-21T10:00:00.000Z'),
      })

    const managed = scanWithBaseline()
    expect(managed.installations[0]?.status).toBe('managed')
    expect(managed.installations[0]?.managed).toEqual({
      installedAt: '2026-11-12T09:14:00.000Z',
      origin: '/src/deploy',
    })

    fixture.write('.claude/skills/deploy/.DS_Store', 'finder junk')
    const afterFinder = scanWithBaseline()
    expect(afterFinder.installations[0]?.status).toBe('managed')
    expect(afterFinder.resources[0]?.files?.map((file) => file.path)).not.toContain('~/.claude/skills/deploy/.DS_Store')

    fixture.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Edited.\n---\n')
    expect(scanWithBaseline().installations[0]?.status).toBe('drifted')

    fixture.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: "unterminated\n---\n')
    expect(scanWithBaseline().installations[0]?.status).toBe('broken')
    expect(scanWithBaseline().installations[0]?.managed).toBeUndefined()
  })

  it('hashes only a name with more than one copy, so identical content is comparable', () => {
    const fixture = fixtureHome()
    fixture.write('.config/opencode/.keep', '')
    fixture.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Ship a release.\n---\n')
    fixture.write('.claude/skills/deploy/notes.md', 'same bytes\n')
    fixture.write('.config/opencode/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Ship a release.\n---\n')
    fixture.write('.config/opencode/skills/deploy/notes.md', 'same bytes\n')
    writeSkill(fixture, 'review', skill('review', 'Review a diff.'))

    const result = scan({
      home: fixture.home,
      selection: ['claude-code', 'opencode'],
      baseline: [],
      generation: 1,
      now: () => new Date('2026-11-21T10:00:00.000Z'),
    })

    const deployResources = result.resources.filter((resource) => resource.name === 'deploy')
    const reviewResource = result.resources.find((resource) => resource.name === 'review')

    expect(deployResources).toHaveLength(2)
    expect(deployResources[0]?.treeHash).toMatch(/^sha256:/)
    expect(deployResources[0]?.treeHash).toBe(deployResources[1]?.treeHash)
    expect(reviewResource?.treeHash).toBeUndefined()
  })

  it('never lists a write staging directory as a skill', () => {
    const fixture = fixtureHome()
    writeSkill(fixture, 'deploy', skill('deploy', 'Ship a release.'))
    fixture.write('.claude/skills/.harnspace-stage-jrn_test/SKILL.md', '---\nname: staged\ndescription: x\n---\n')

    const result = scanFixture(fixture)

    expect(result.installations.map((installation) => installation.name)).toEqual(['deploy'])
    expect(result.problems).toEqual([])
  })
})
