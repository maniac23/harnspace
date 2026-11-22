import { afterEach, describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import { readersOfFolder } from '../../src/main/write/readers'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * The install preview's "other agents read this folder" sentence. A new target
 * has no Installation yet, so the scan cannot answer it; the descriptors can,
 * because a compatibility source is a second pair pointing at one folder.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor]

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the readers of an install folder', () => {
  it('names every other agent and source that points at the neutral directory', () => {
    const fixture = fixtureHome()

    expect(
      readersOfFolder({
        adapters,
        home: fixture.home,
        agentId: 'codex',
        sourceId: 'skills-native',
        folderPath: fixture.home.resolve('.agents/skills'),
      }),
    ).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents' },
      { agentId: 'cursor', sourceId: 'skills-compat-agents' },
      { agentId: 'opencode', sourceId: 'skills-compat-agents' },
    ])
  })

  it('names the compatibility readers of Claude Code’s own folder', () => {
    const fixture = fixtureHome()

    expect(
      readersOfFolder({
        adapters,
        home: fixture.home,
        agentId: 'claude-code',
        sourceId: 'skills-native',
        folderPath: fixture.home.resolve('.claude/skills'),
      }),
    ).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-claude' },
      { agentId: 'cursor', sourceId: 'skills-compat-claude' },
      { agentId: 'opencode', sourceId: 'skills-compat-claude' },
    ])
  })

  it('finds no other reader for OpenCode’s own folder', () => {
    const fixture = fixtureHome()

    expect(
      readersOfFolder({
        adapters,
        home: fixture.home,
        agentId: 'opencode',
        sourceId: 'skills-native',
        folderPath: fixture.home.resolve('.config/opencode/skills'),
      }),
    ).toEqual([])
  })
})
