import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import type { ScanResult } from '../../src/shared/scan'
import { resolveRevealPath } from '../../src/main/reveal'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

const homes: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  homes.push(fixture)
  return fixture
}

const scanWith = (resolvedPath: string | null): ScanResult | null =>
  resolvedPath === null
    ? null
    : {
        generation: 1,
        startedAt: '2026-11-21T10:00:00.000Z',
        completedAt: '2026-11-21T10:00:01.000Z',
        agents: [],
        resources: [],
        installations: [
          {
            agentId: 'claude-code',
            sourceId: 'skills-native',
            role: 'native',
            kind: 'skill',
            name: 'deploy',
            resourcePath: '~/.claude/skills/deploy',
            resolvedPath,
            status: 'detected',
          },
        ],
        problems: [],
        counters: {
          filesRead: 1,
          sourcesRead: 1,
          sourcesAbsent: 0,
          sourcesUnreadable: 0,
          installationsProduced: 1,
          shadowed: 0,
        },
      }

afterEach(() => {
  for (const fixture of homes.splice(0)) fixture.dispose()
})

describe('resolving a Reveal target', () => {
  it('reveals the nearest existing ancestor of an absent source, so an empty state has somewhere to go', () => {
    const fixture = fixtureHome()

    expect(
      resolveRevealPath(
        { kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' },
        {
          home: fixture.home,
          scan: () => null,
        },
      ),
    ).toBe(fixture.root)

    fixture.write('.claude/settings.json', '{}')
    expect(
      resolveRevealPath(
        { kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' },
        {
          home: fixture.home,
          scan: () => null,
        },
      ),
    ).toBe(fixture.home.resolve('.claude'))
  })

  it('reveals the source itself once it exists, readably or not', () => {
    const fixture = fixtureHome()
    fixture.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')

    expect(
      resolveRevealPath(
        { kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' },
        {
          home: fixture.home,
          scan: () => null,
        },
      ),
    ).toBe(fixture.home.resolve('.claude/skills'))
  })

  it('reveals an Installation by identity, and reports not-found once it is gone', () => {
    const fixture = fixtureHome()
    const manifest = fixture.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')
    const resolvedPath = dirname(manifest)
    const target = {
      kind: 'installation' as const,
      agentId: 'claude-code' as const,
      sourceId: 'skills-native',
      resourceName: 'deploy',
    }

    expect(resolveRevealPath(target, { home: fixture.home, scan: () => scanWith(resolvedPath) })).toBe(resolvedPath)
    expect(
      resolveRevealPath(
        { ...target, resourceName: 'DEPLOY' },
        { home: fixture.home, scan: () => scanWith(resolvedPath) },
      ),
    ).toBe(resolvedPath)

    expect(resolveRevealPath(target, { home: fixture.home, scan: () => scanWith(`${resolvedPath}-moved`) })).toBeNull()
  })

  it('resolves no unknown source id and no backup when no backup root is known', () => {
    const fixture = fixtureHome()

    expect(
      resolveRevealPath(
        { kind: 'source', agentId: 'claude-code', sourceId: 'no-such-source' },
        {
          home: fixture.home,
          scan: () => null,
        },
      ),
    ).toBeNull()
    expect(
      resolveRevealPath({ kind: 'backup', backupId: 'bkp_1' }, { home: fixture.home, scan: () => null }),
    ).toBeNull()
  })

  it('reveals a backup directory a failed write named, and not one that is gone', () => {
    const fixture = fixtureHome()
    const backupsRoot = join(fixture.root, 'backups')
    const present = join(backupsRoot, 'bkp_present')
    mkdirSync(present, { recursive: true })

    expect(
      resolveRevealPath(
        { kind: 'backup', backupId: 'bkp_present' },
        { home: fixture.home, scan: () => null, backupsRoot },
      ),
    ).toBe(present)
    expect(
      resolveRevealPath(
        { kind: 'backup', backupId: 'bkp_gone' },
        { home: fixture.home, scan: () => null, backupsRoot },
      ),
    ).toBeNull()
  })
})
