import { mkdirSync } from 'node:fs'

import { afterEach, describe, expect, it } from 'vitest'

import { planInstall, type WritePlan } from '../../src/main/write/plan'
import type { AgentId } from '../../src/shared/agents'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `write-path.md`'s source validation: a picked folder or an Installation is
 * copied only when the target agent would read the result as a skill. The
 * manifest is parsed once, with that agent's own frontmatter rules, and any
 * failure is a blocking `source-invalid` conflict rather than a write that the
 * follow-up scan then calls Broken.
 */

const SOURCE = '.origins/deploy'
const FOLDER = 'deploy'

const TARGETS: Readonly<Record<AgentId, string>> = {
  'claude-code': '.claude/skills/deploy',
  codex: '.agents/skills/deploy',
  opencode: '.config/opencode/skills/deploy',
  cursor: '.cursor/skills/deploy',
  'copilot-vscode': '.copilot/skills/deploy',
}

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  fixtures.push(home)
  return home
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

const planFor = (home: FixtureHome, agentId: AgentId): WritePlan =>
  planInstall({
    home: home.home,
    agentId,
    sourceId: 'skills-native',
    resourceName: FOLDER,
    sourcePath: home.home.resolve(SOURCE),
    targetPath: home.home.resolve(TARGETS[agentId]),
    targetStatus: 'absent',
  })

const manifest = (home: FixtureHome, text: string): void => {
  home.write(`${SOURCE}/SKILL.md`, text)
}

const invalid = (home: FixtureHome, agentId: AgentId, message: string): WritePlan => {
  const plan = planFor(home, agentId)
  expect(plan.conflicts).toHaveLength(1)
  expect(plan.conflicts[0]?.code).toBe('source-invalid')
  expect(plan.conflicts[0]?.message).toContain(message)
  expect(plan.entries).toEqual([])
  expect(plan.fileCount).toBe(0)
  return plan
}

const WRITERS = ['claude-code', 'codex', 'opencode'] as const

describe('a source with no usable manifest', () => {
  it.each(WRITERS)('blocks an empty folder for %s before any tree is read', (agentId) => {
    const home = fixtureHome()
    mkdirSync(home.home.resolve(SOURCE), { recursive: true })

    invalid(home, agentId, 'SKILL.md')
  })

  it.each(WRITERS)('blocks a README-only folder for %s', (agentId) => {
    const home = fixtureHome()
    home.write(`${SOURCE}/README.md`, '# not a skill\n')

    invalid(home, agentId, 'SKILL.md')
  })

  it('blocks a SKILL.md that is not a file', () => {
    const home = fixtureHome()
    mkdirSync(home.home.resolve(`${SOURCE}/SKILL.md`), { recursive: true })
    home.write(`${SOURCE}/README.md`, '# not a skill\n')

    invalid(home, 'opencode', 'SKILL.md')
  })

  it.each(WRITERS)('blocks a SKILL.md with no frontmatter for %s', (agentId) => {
    const home = fixtureHome()
    manifest(home, '# deploy\n\nNo frontmatter.\n')

    invalid(home, agentId, 'frontmatter')
  })

  it.each(WRITERS)('blocks malformed YAML for %s', (agentId) => {
    const home = fixtureHome()
    manifest(home, '---\nname: "deploy\n---\n')

    invalid(home, agentId, 'cannot use this SKILL.md')
  })
})

describe('the target agent’s frontmatter rules', () => {
  it('blocks a Codex source with no name', () => {
    const home = fixtureHome()
    manifest(home, '---\ndescription: Ship a release.\n---\n')

    invalid(home, 'codex', 'Codex requires a name')
  })

  it('blocks a Codex source with no description', () => {
    const home = fixtureHome()
    manifest(home, '---\nname: deploy\n---\n')

    invalid(home, 'codex', 'Codex requires a description')
  })

  it('lets Claude and OpenCode copy a manifest with no fields', () => {
    const home = fixtureHome()
    manifest(home, '---\n---\n\n# deploy\n')

    expect(planFor(home, 'claude-code').conflicts).toEqual([])
    expect(planFor(home, 'opencode').conflicts).toEqual([])
  })

  it('blocks a Cursor source whose name does not match the folder', () => {
    const home = fixtureHome()
    manifest(home, '---\nname: Deploy\ndescription: Ship a release.\n---\n')

    invalid(home, 'cursor', 'Cursor requires an acceptable name')
  })

  it('blocks a Copilot source whose name is not lowercase', () => {
    const home = fixtureHome()
    manifest(home, '---\nname: Deploy\ndescription: Ship a release.\n---\n')

    invalid(home, 'copilot-vscode', 'Copilot requires an acceptable name')
  })

  it.each([
    ['cursor', '---\ndescription: Ship a release.\n---\n', 'Cursor requires a name'],
    ['cursor', '---\nname: deploy\n---\n', 'Cursor requires a description'],
    ['copilot-vscode', '---\ndescription: Ship a release.\n---\n', 'Copilot requires a name'],
    ['copilot-vscode', '---\nname: deploy\n---\n', 'Copilot requires a description'],
  ] as const)('blocks a %s source without a required field', (agentId, text, message) => {
    const home = fixtureHome()
    manifest(home, text)

    invalid(home, agentId, message)
  })

  it('does not compare the folder name for Codex', () => {
    const home = fixtureHome()
    manifest(home, '---\nname: other\ndescription: Ship a release.\n---\n')

    expect(planFor(home, 'codex').conflicts).toEqual([])
  })
})

describe('a valid source', () => {
  it.each(WRITERS)('still plans an install for %s', (agentId) => {
    const home = fixtureHome()
    manifest(home, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
    home.write(`${SOURCE}/reference.md`, '# Reference\n')

    const plan = planFor(home, agentId)

    expect(plan.conflicts).toEqual([])
    expect(plan.fileCount).toBe(2)
    expect(plan.expectedSourceHash).toMatch(/^sha256:/)
  })
})
