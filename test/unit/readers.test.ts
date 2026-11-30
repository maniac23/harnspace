import { mkdirSync, symlinkSync } from 'node:fs'
import { dirname } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import { readersOf } from '../../src/main/write/readers'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * One reader model for install, remove and restore. It walks descriptors, not a
 * scan, so a deselected agent still appears; it names a pair whose agent has no
 * directory as a potential reader rather than a current one.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor]

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

const link = (fixture: FixtureHome, from: string, to: string): void => {
  const path = fixture.home.resolve(from)
  mkdirSync(dirname(path), { recursive: true })
  symlinkSync(fixture.home.resolve(to), path)
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('the readers of a write target', () => {
  it('names every other pair that reads a shared neutral path, regardless of scan selection', () => {
    const fixture = fixtureHome()
    fixture.write('.codex/.keep', '')
    fixture.write('.cursor/.keep', '')
    fixture.write('.copilot/.keep', '')
    fixture.write('.config/opencode/opencode.json', '{}')
    fixture.write('.agents/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')

    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'codex',
        sourceId: 'skills-native',
        targetPath: fixture.home.resolve('.agents/skills/deploy'),
      }),
    ).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'available' },
      { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
      { agentId: 'opencode', sourceId: 'skills-compat-agents', availability: 'available' },
    ])
  })

  it('names a pair whose agent has no directory as a potential reader', () => {
    const fixture = fixtureHome()
    fixture.write('.agents/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')

    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'codex',
        sourceId: 'skills-native',
        targetPath: fixture.home.resolve('.agents/skills/deploy'),
      }),
    ).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'potential' },
      { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'potential' },
      { agentId: 'opencode', sourceId: 'skills-compat-agents', availability: 'potential' },
    ])
  })

  it('names the compatibility readers of Claude Code’s own folder', () => {
    const fixture = fixtureHome()
    fixture.write('.claude/settings.json', '{}')
    fixture.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')

    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'claude-code',
        sourceId: 'skills-native',
        targetPath: fixture.home.resolve('.claude/skills/deploy'),
      }),
    ).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-claude', availability: 'potential' },
      { agentId: 'cursor', sourceId: 'skills-compat-claude', availability: 'potential' },
      { agentId: 'opencode', sourceId: 'skills-compat-claude', availability: 'potential' },
    ])
  })

  it('finds no other reader for OpenCode’s own folder', () => {
    const fixture = fixtureHome()
    fixture.write('.config/opencode/opencode.json', '{}')

    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'opencode',
        sourceId: 'skills-native',
        targetPath: fixture.home.resolve('.config/opencode/skills/deploy'),
      }),
    ).toEqual([])
  })

  it('lets a flat-or-nested source read a skill below its root', () => {
    const fixture = fixtureHome()
    fixture.write('.config/opencode/opencode.json', '{}')
    fixture.write('.config/opencode/skills/group/deploy/SKILL.md', '---\nname: deploy\n---\n')

    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'opencode',
        sourceId: 'skills-compat-claude',
        targetPath: fixture.home.resolve('.config/opencode/skills/group/deploy'),
      }),
    ).toEqual([{ agentId: 'opencode', sourceId: 'skills-native', availability: 'available' }])
  })

  it('stops a flat-or-nested source at the reader’s nesting limit', () => {
    const fixture = fixtureHome()
    fixture.write('.config/opencode/opencode.json', '{}')

    const atLimit = '.config/opencode/skills/a/b/c/d/e/deploy'
    fixture.write(`${atLimit}/SKILL.md`, '---\nname: deploy\n---\n')
    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'opencode',
        sourceId: 'skills-compat-claude',
        targetPath: fixture.home.resolve(atLimit),
      }),
    ).toEqual([{ agentId: 'opencode', sourceId: 'skills-native', availability: 'available' }])

    const tooDeep = '.config/opencode/skills/a/b/c/d/e/f/deploy'
    fixture.write(`${tooDeep}/SKILL.md`, '---\nname: deploy\n---\n')
    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'opencode',
        sourceId: 'skills-compat-claude',
        targetPath: fixture.home.resolve(tooDeep),
      }),
    ).toEqual([])
  })

  it('resolves a symlinked source root to the same readers', () => {
    const fixture = fixtureHome()
    fixture.write('.shared/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')
    fixture.write('.codex/.keep', '')
    fixture.write('.cursor/.keep', '')
    fixture.write('.copilot/.keep', '')
    fixture.write('.config/opencode/opencode.json', '{}')
    link(fixture, '.agents/skills', '.shared/skills')

    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'codex',
        sourceId: 'skills-native',
        targetPath: fixture.home.resolve('.agents/skills/deploy'),
      }),
    ).toEqual([
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'available' },
      { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
      { agentId: 'opencode', sourceId: 'skills-compat-agents', availability: 'available' },
    ])
  })

  it('does not treat the referent’s readers as readers of a symlink being removed', () => {
    const fixture = fixtureHome()
    fixture.write('.agents/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')
    fixture.write('.claude/settings.json', '{}')
    fixture.write('.cursor/.keep', '')
    fixture.write('.copilot/.keep', '')
    fixture.write('.config/opencode/opencode.json', '{}')
    link(fixture, '.claude/skills/deploy', '.agents/skills/deploy')

    expect(
      readersOf({
        adapters,
        home: fixture.home,
        agentId: 'opencode',
        sourceId: 'skills-compat-claude',
        targetPath: fixture.home.resolve('.claude/skills/deploy'),
      }),
    ).toEqual([
      { agentId: 'claude-code', sourceId: 'skills-native', availability: 'available' },
      { agentId: 'copilot-vscode', sourceId: 'skills-compat-claude', availability: 'available' },
      { agentId: 'cursor', sourceId: 'skills-compat-claude', availability: 'available' },
    ])
  })
})
