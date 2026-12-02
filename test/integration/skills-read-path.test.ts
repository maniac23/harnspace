import { chmodSync, rmSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppStateSchema, type AppState } from '../../src/shared/ipc/state'
import { TRUSTED_SENDER, createCompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

const homes: FixtureHome[] = []
const disposers: (() => void)[] = []

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  homes.push(fixture)
  return fixture
}

const fixtureOver = (home: FixtureHome, options: { reveal?: (path: string) => void } = {}) => {
  const fixture = createCompositionFixture('harnspace-skills-', {
    home,
    reveal: options.reveal,
    now: () => new Date('2026-11-21T10:00:00.000Z'),
  })
  disposers.push(fixture.dispose)
  return fixture
}

const stateOf = async (invoke: ReturnType<ReturnType<typeof fixtureOver>['open']>['invoke']): Promise<AppState> => {
  const reply = await invoke('app:state', undefined, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`boot state refused: ${reply.error.code}`)
  return AppStateSchema.parse(reply.data)
}

const writeSkill = (home: FixtureHome, directory: string, name: string, description?: string): void => {
  const frontmatter = description === undefined ? `name: ${name}` : `name: ${name}\ndescription: ${description}`
  home.write(`.claude/skills/${directory}/SKILL.md`, `---\n${frontmatter}\n---\n\n# ${name}\n`)
}

const rowsOf = (state: AppState) =>
  state.scan?.installations.map((installation) => ({
    agentId: installation.agentId,
    sourceId: installation.sourceId,
    name: installation.name,
    resourcePath: installation.resourcePath,
    status: installation.status,
  })) ?? []

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose()
  for (const home of homes.splice(0)) {
    try {
      chmodSync(home.home.resolve('.claude/skills'), 0o755)
    } catch {
      // The test may have left no skills folder, or already restored it.
    }
    home.dispose()
  }
})

describe('the read path reaching a screen', () => {
  it('puts every row, name, description and status in the one state the launch pushes', async () => {
    const home = fixtureHome()
    writeSkill(home, 'deploy', 'deploy', 'Ship a release.')
    writeSkill(home, 'review', 'review', 'Review a diff.')

    const { invoke } = fixtureOver(home).open()
    const state = await stateOf(invoke)

    expect(state.scan?.generation).toBe(1)
    expect(rowsOf(state)).toEqual([
      {
        agentId: 'claude-code',
        sourceId: 'skills-native',
        name: 'deploy',
        resourcePath: '~/.claude/skills/deploy',
        status: 'detected',
      },
      {
        agentId: 'claude-code',
        sourceId: 'skills-native',
        name: 'review',
        resourcePath: '~/.claude/skills/review',
        status: 'detected',
      },
    ])
    expect(state.scan?.resources.map((resource) => [resource.name, resource.description])).toEqual([
      ['deploy', 'Ship a release.'],
      ['review', 'Review a diff.'],
    ])
  })

  it('rebuilds the same rows when the index file is deleted and the app relaunches', async () => {
    const home = fixtureHome()
    writeSkill(home, 'deploy', 'deploy', 'Ship a release.')

    const fixture = fixtureOver(home)
    const first = fixture.open()
    const before = await stateOf(first.invoke)

    first.db.close()
    rmSync(fixture.file, { force: true })
    rmSync(`${fixture.file}-wal`, { force: true })
    rmSync(`${fixture.file}-shm`, { force: true })

    const second = fixture.open()
    const after = await stateOf(second.invoke)

    // The launch import is the one mutation behind this boot state.
    expect(after.revision).toBe(1)
    expect(after.scan?.generation).toBe(1)
    expect(rowsOf(after)).toEqual(rowsOf(before))
    expect(after.scan?.resources.map((resource) => resource.description)).toEqual(
      before.scan?.resources.map((resource) => resource.description),
    )
  })

  it('shows a designed empty state for a source that does not exist, and reveals the folder that would hold it', async () => {
    const home = fixtureHome()
    home.write('.claude/settings.json', '{}')
    const reveal = vi.fn<(path: string) => void>()

    const { invoke } = fixtureOver(home, { reveal }).open()
    const state = await stateOf(invoke)

    expect(state.scan?.agents[0]).toMatchObject({ available: true, kinds: { skill: 'empty' }, counts: { skill: 0 } })
    expect(state.scan?.installations).toEqual([])
    expect(state.scan?.problems).toEqual([])

    const revealed = await invoke(
      'system:reveal',
      { kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' },
      TRUSTED_SENDER,
    )

    expect(revealed).toEqual({ ok: true, data: null })
    expect(reveal).toHaveBeenCalledWith(home.home.resolve('.claude'))
  })

  it('shows an error state for a source that cannot be read, and reveals the unreadable folder', async () => {
    const home = fixtureHome()
    writeSkill(home, 'deploy', 'deploy', 'Ship a release.')
    chmodSync(home.home.resolve('.claude/skills'), 0o000)
    const reveal = vi.fn<(path: string) => void>()

    const { invoke } = fixtureOver(home, { reveal }).open()
    const state = await stateOf(invoke)

    expect(state.scan?.agents[0]).toMatchObject({
      available: true,
      kinds: { skill: 'unreadable' },
      counts: { skill: 0 },
    })
    expect(state.scan?.problems).toEqual([
      expect.objectContaining({ code: 'source-unreadable', path: '~/.claude/skills' }),
    ])

    const revealed = await invoke(
      'system:reveal',
      { kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' },
      TRUSTED_SENDER,
    )

    expect(revealed).toEqual({ ok: true, data: null })
    expect(reveal).toHaveBeenCalledWith(home.home.resolve('.claude/skills'))
  })

  it('refuses a stale Reveal identity with not-found and touches no Finder call', async () => {
    const home = fixtureHome()
    const reveal = vi.fn<(path: string) => void>()
    const { invoke } = fixtureOver(home, { reveal }).open()

    const reply = await invoke(
      'system:reveal',
      { kind: 'installation', agentId: 'claude-code', sourceId: 'skills-native', resourceName: 'gone' },
      TRUSTED_SENDER,
    )

    expect(reply).toEqual({ ok: false, error: { code: 'not-found' } })
    expect(reveal).not.toHaveBeenCalled()
  })
})
