import { utimesSync } from 'node:fs'

import { afterEach, describe, expect, it } from 'vitest'

import { scan, type ScanOptions } from '../../src/main/scan/scan'
import { ScanResultSchema } from '../../src/shared/scan'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const fixture = createFixtureHome()
  fixtures.push(fixture)
  return fixture
}

const fixedNow = () => new Date('2026-11-21T10:00:00.000Z')

const scanFixture = (fixture: FixtureHome, options: Partial<ScanOptions> = {}) =>
  scan({
    home: fixture.home,
    selection: ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'],
    baseline: [],
    generation: 1,
    now: fixedNow,
    ...options,
  })

const skillFiles = (name: string, description?: string): Record<string, string> => ({
  'SKILL.md': `---\nname: ${name}\n${description === undefined ? '' : `description: ${description}\n`}---\n\n# ${name}\n`,
})

const writeSkill = (
  fixture: FixtureHome,
  directory: string,
  name: string,
  description?: string,
  support: Record<string, string> = {},
): void => {
  const files = skillFiles(name, description)
  for (const [path, content] of Object.entries({ ...files, ...support })) {
    fixture.write(`${directory}/${path}`, content)
  }
}

/** A source root exists when any file under it does; an empty throwaway is enough. */
const makeAvailable = (fixture: FixtureHome, relative: string): void => {
  fixture.write(`${relative}/.keep`, '')
}

const writeManifest = (fixture: FixtureHome, path: string, manifest: Record<string, unknown>): void => {
  fixture.write(path, JSON.stringify(manifest))
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('five agents, three kinds', () => {
  it('reads every kind each agent has a source for, and leaves absent sources silent', () => {
    const fixture = fixtureHome()

    // Claude Code: skills, a plugin bundle, and user-scope MCP.
    makeAvailable(fixture, '.claude')
    writeSkill(fixture, '.claude/skills/claude-skill', 'claude-skill', 'Claude skill.')
    writeManifest(fixture, '.claude/plugins/claude-plugin/.claude-plugin/plugin.json', {
      name: 'claude-plugin',
      version: '1.0.0',
      description: 'A Claude Code plugin.',
    })
    fixture.write('.claude.json', JSON.stringify({ mcpServers: { 'claude-server': { command: 'run-claude' } } }))

    // Codex: the neutral skill directory, its cache-shaped plugins, TOML MCP.
    makeAvailable(fixture, '.codex')
    writeSkill(fixture, '.agents/skills/codex-skill', 'codex-skill', 'Codex skill.')
    writeManifest(fixture, '.codex/plugins/cache/market/codex-plugin/1.0.0/.codex-plugin/plugin.json', {
      name: 'codex-plugin',
      version: '1.0.0',
      description: 'A Codex plugin.',
    })
    fixture.write('.codex/config.toml', '[mcp_servers.codex-server]\ncommand = "run-codex"\n')

    // OpenCode: flat native skill, JS module plugin, current MCP shape.
    makeAvailable(fixture, '.config/opencode')
    fixture.write(
      '.config/opencode/skills/opencode-flat.md',
      '---\nname: opencode-flat\ndescription: Flat OpenCode skill.\n---\n',
    )
    fixture.write('.config/opencode/plugins/opencode-module.ts', 'export default {}\n')
    fixture.write(
      '.config/opencode/opencode.json',
      JSON.stringify({ mcp: { servers: { 'opencode-server': { type: 'local', command: ['run-opencode'] } } } }),
    )

    // Cursor: its own skill directory, local plugin, MCP file.
    makeAvailable(fixture, '.cursor')
    writeSkill(fixture, '.cursor/skills/cursor-skill', 'cursor-skill', 'Cursor skill.')
    writeManifest(fixture, '.cursor/plugins/local/cursor-plugin/plugin.json', {
      name: 'cursor-plugin',
      version: '2.0.0',
      description: 'A Cursor plugin.',
    })
    fixture.write('.cursor/mcp.json', JSON.stringify({ mcpServers: { 'cursor-server': { command: 'run-cursor' } } }))

    // Copilot: its own skill directory, installed plugin, portable MCP file.
    makeAvailable(fixture, '.copilot')
    writeSkill(fixture, '.copilot/skills/copilot-skill', 'copilot-skill', 'Copilot skill.')
    writeManifest(fixture, '.copilot/installed-plugins/market/copilot-plugin/plugin.json', {
      name: 'copilot-plugin',
      version: '3.0.0',
      description: 'A Copilot plugin.',
    })
    fixture.write(
      '.copilot/mcp-config.json',
      JSON.stringify({ mcpServers: { 'copilot-server': { command: 'run-copilot' } } }),
    )

    const result = scanFixture(fixture)

    for (const observation of result.agents) {
      expect(observation.available).toBe(true)
      for (const kind of ['skill', 'plugin', 'mcp'] as const) {
        expect(observation.kinds[kind]).toBe('ok')
        expect(observation.counts[kind]).toBeGreaterThan(0)
      }
    }

    const has = (agentId: string, kind: string, sourceId: string, name: string): boolean =>
      result.installations.some(
        (installation) =>
          installation.agentId === agentId &&
          installation.kind === kind &&
          installation.sourceId === sourceId &&
          installation.name === name,
      )

    expect(has('claude-code', 'skill', 'skills-native', 'claude-skill')).toBe(true)
    expect(has('claude-code', 'plugin', 'plugins-root', 'claude-plugin')).toBe(true)
    expect(has('claude-code', 'mcp', 'mcp-native', 'claude-server')).toBe(true)

    expect(has('codex', 'skill', 'skills-native', 'codex-skill')).toBe(true)
    expect(has('codex', 'plugin', 'plugins-root', 'codex-plugin')).toBe(true)
    expect(has('codex', 'mcp', 'mcp-native', 'codex-server')).toBe(true)

    expect(has('opencode', 'skill', 'skills-native', 'opencode-flat')).toBe(true)
    expect(has('opencode', 'plugin', 'plugins-root', 'opencode-module')).toBe(true)
    expect(has('opencode', 'mcp', 'mcp-native-json', 'opencode-server')).toBe(true)

    expect(has('cursor', 'skill', 'skills-native', 'cursor-skill')).toBe(true)
    expect(has('cursor', 'plugin', 'plugins-root', 'cursor-plugin')).toBe(true)
    expect(has('cursor', 'mcp', 'mcp-native', 'cursor-server')).toBe(true)

    expect(has('copilot-vscode', 'skill', 'skills-native', 'copilot-skill')).toBe(true)
    expect(has('copilot-vscode', 'plugin', 'plugins-root', 'copilot-plugin')).toBe(true)
    expect(has('copilot-vscode', 'mcp', 'mcp-native-portable', 'copilot-server')).toBe(true)

    expect(result.problems).toEqual([])
    expect(() => ScanResultSchema.parse(result)).not.toThrow()
    expect(result.resources.find((resource) => resource.name === 'claude-plugin')?.manifest).toEqual({
      name: 'claude-plugin',
      version: '1.0.0',
      description: 'A Claude Code plugin.',
    })
    expect(result.resources.find((resource) => resource.name === 'opencode-server')?.path).toBe(
      '~/.config/opencode/opencode.json',
    )
  })

  it('fans one neutral-directory install out to every agent that loads it', () => {
    const fixture = fixtureHome()
    for (const root of ['.codex', '.config/opencode', '.cursor', '.copilot']) makeAvailable(fixture, root)
    writeSkill(fixture, '.agents/skills/deploy', 'deploy', 'Ship a release.', { 'scripts/run.sh': '#!/bin/sh\n' })

    const result = scanFixture(fixture)
    const codex = result.agents.find((observation) => observation.agentId === 'codex')
    const claude = result.agents.find((observation) => observation.agentId === 'claude-code')

    expect(codex).toMatchObject({ available: true, counts: { skill: 1 } })
    expect(claude).toMatchObject({ available: false, counts: { skill: 0 } })

    const rows = result.installations.filter((installation) => installation.kind === 'skill')
    expect(rows.map((installation) => [installation.agentId, installation.sourceId, installation.role])).toEqual([
      ['codex', 'skills-native', 'native'],
      ['copilot-vscode', 'skills-compat-agents', 'compat'],
      ['cursor', 'skills-compat-agents', 'compat'],
      ['opencode', 'skills-compat-agents', 'compat'],
    ])
    expect(new Set(rows.map((installation) => installation.resourcePath))).toEqual(new Set(['~/.agents/skills/deploy']))
    expect(new Set(rows.map((installation) => installation.resolvedPath))).toEqual(
      new Set([fixture.home.resolve('.agents/skills/deploy')]),
    )

    expect(result.resources).toHaveLength(1)
    expect(result.resources[0]?.files).toEqual([
      { path: '~/.agents/skills/deploy/SKILL.md', size: expect.any(Number) },
      { path: '~/.agents/skills/deploy/scripts/run.sh', size: expect.any(Number) },
    ])
    expect(result.counters.filesRead).toBe(2)
  })

  it('records the lower-precedence copy as shadowed, excludes it from counts, and keeps it reachable', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    writeSkill(fixture, '.claude/skills/deploy', 'deploy', 'The shadowed copy.')
    writeSkill(fixture, '.config/opencode/skills/deploy', 'deploy', 'The winning copy.')

    const result = scanFixture(fixture, { selection: ['opencode'] })

    const rows = result.installations.filter((installation) => installation.kind === 'skill')
    expect(rows).toHaveLength(2)

    const shadowed = rows.find((installation) => installation.sourceId === 'skills-compat-claude')
    const winner = rows.find((installation) => installation.sourceId === 'skills-native')
    expect(shadowed).toMatchObject({ shadowedBy: 'skills-native', status: 'detected' })
    expect(winner?.shadowedBy).toBeUndefined()
    expect(shadowed?.resolvedPath).toBe(fixture.home.resolve('.claude/skills/deploy'))
    expect(result.agents[0]?.counts.skill).toBe(1)
    expect(result.counters.shadowed).toBe(1)
  })

  it('reads OpenCode flat files, nested skills, and treats a folder without SKILL.md as organisation', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    fixture.write('.config/opencode/skills/flat.md', '---\nname: flat\ndescription: Flat.\n---\n')
    writeSkill(fixture, '.config/opencode/skills/nested', 'nested', 'Nested.')
    writeSkill(fixture, '.config/opencode/skills/category/deep', 'deep', 'Deeply nested.')
    fixture.write('.config/opencode/skills/category/README.txt', 'an organisational folder')

    const result = scanFixture(fixture, { selection: ['opencode'] })

    expect(result.agents[0]).toMatchObject({ available: true, kinds: { skill: 'ok' }, counts: { skill: 3 } })
    expect(result.installations.map((installation) => installation.name).sort()).toEqual(['deep', 'flat', 'nested'])
    expect(result.problems).toEqual([])
  })

  it('marks a listing over the cap partial and keeps only what was listed', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    for (const name of ['a', 'b', 'c']) writeSkill(fixture, `.claude/skills/${name}`, name)

    const result = scanFixture(fixture, {
      selection: ['claude-code'],
      caps: { maxEntries: 2, maxFiles: 5_000, maxFileBytes: 1024 * 1024 },
    })

    expect(result.agents[0]).toMatchObject({ kinds: { skill: 'partial' }, counts: { skill: 2 } })
    expect(result.installations.map((installation) => installation.name)).toEqual(['a', 'b'])
    expect(result.problems).toEqual([
      expect.objectContaining({ code: 'truncated-listing', severity: 'kind-partial', path: '~/.claude/skills' }),
    ])
  })

  it('lists a tree over the file cap, skips its hash, and reports too-large on the resource', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    writeSkill(fixture, '.claude/skills/vendored', 'vendored', 'A vendored tree.', {
      'assets/one.bin': 'one',
      'assets/two.bin': 'two',
    })

    const caps = { maxEntries: 10_000, maxFiles: 2, maxFileBytes: 1024 * 1024 }
    const result = scanFixture(fixture, { selection: ['claude-code'], caps })

    expect(result.installations).toHaveLength(1)
    expect(result.installations[0]).toMatchObject({ name: 'vendored', status: 'broken' })
    expect(result.problems).toEqual([expect.objectContaining({ code: 'too-large', severity: 'resource-broken' })])
  })

  it('applies each agent’s documented frontmatter rules to the same skill', () => {
    const fixture = fixtureHome()
    for (const root of ['.codex', '.config/opencode', '.cursor', '.copilot']) makeAvailable(fixture, root)
    writeSkill(fixture, '.agents/skills/missing-description', 'missing-description')

    const result = scanFixture(fixture)

    const statusFor = (agentId: string) =>
      result.installations.find((installation) => installation.agentId === agentId && installation.kind === 'skill')
        ?.status

    expect(statusFor('codex')).toBe('broken')
    expect(statusFor('opencode')).toBe('detected')
    expect(statusFor('cursor')).toBe('broken')
    expect(statusFor('copilot-vscode')).toBe('broken')
    expect(result.problems).toContainEqual(
      expect.objectContaining({ code: 'missing-required-field', severity: 'resource-broken' }),
    )
    expect(result.problems.filter((problem) => problem.code === 'missing-required-field')).toHaveLength(3)
  })

  it('finds plugins at the declared depth and marks a plugin without its manifest Broken', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.codex')
    writeManifest(fixture, '.codex/plugins/cache/market/good/1.0.0/.codex-plugin/plugin.json', {
      name: 'good-plugin',
    })
    makeAvailable(fixture, '.codex/plugins/cache/market/hollow/2.0.0')

    const result = scanFixture(fixture, { selection: ['codex'] })
    const rows = result.installations.filter((installation) => installation.kind === 'plugin')

    expect(rows).toHaveLength(2)
    expect(rows.find((installation) => installation.name === 'good-plugin')?.status).toBe('detected')
    expect(rows.find((installation) => installation.name === '2.0.0')).toMatchObject({ status: 'broken' })
    expect(result.problems).toEqual([
      expect.objectContaining({ code: 'missing-manifest', severity: 'resource-broken' }),
    ])
  })

  it('counts a bundle from its own folders and files, dated by its newest file', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    writeManifest(fixture, '.claude/plugins/build-tools/.claude-plugin/plugin.json', {
      name: 'build-tools',
      version: '1.2.0',
    })
    writeSkill(fixture, '.claude/plugins/build-tools/skills/lint', 'lint')
    writeSkill(fixture, '.claude/plugins/build-tools/skills/bundle', 'bundle')
    fixture.write('.claude/plugins/build-tools/commands/release.md', 'release')
    fixture.write('.claude/plugins/build-tools/agents/reviewer.md', 'reviewer')
    fixture.write(
      '.claude/plugins/build-tools/mcp.json',
      JSON.stringify({ mcpServers: { database: { command: 'run' }, api: { url: 'https://example.test' } } }),
    )
    const hooks = fixture.write(
      '.claude/plugins/build-tools/hooks/hooks.json',
      JSON.stringify({ hooks: { PreToolUse: [], Stop: [] } }),
    )
    const newest = new Date('2027-01-02T03:04:05.000Z')
    utimesSync(hooks, newest, newest)

    const result = scanFixture(fixture, { selection: ['claude-code'] })
    const resource = result.resources.find((candidate) => candidate.name === 'build-tools')

    expect(resource?.bundle).toEqual({
      contents: { skills: 2, commands: 1, agents: 1, hooks: 2, mcpServers: 2 },
      modifiedAt: newest.toISOString(),
    })
    expect(result.problems).toEqual([])
    expect(result.counters.filesRead).toBe(7)
    expect(() => ScanResultSchema.parse(result)).not.toThrow()
  })

  it('reports zero for bundle folders and files the bundle does not have', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    writeManifest(fixture, '.claude/plugins/bare/.claude-plugin/plugin.json', { name: 'bare' })

    const resource = scanFixture(fixture, { selection: ['claude-code'] }).resources.find(
      (candidate) => candidate.name === 'bare',
    )

    expect(resource?.bundle?.contents).toEqual({ skills: 0, commands: 0, agents: 0, hooks: 0, mcpServers: 0 })
    expect(resource?.bundle?.modifiedAt).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/))
  })

  it('leaves the bundle unknown when a nested file does not parse', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    writeManifest(fixture, '.claude/plugins/broken-hooks/.claude-plugin/plugin.json', { name: 'broken-hooks' })
    fixture.write('.claude/plugins/broken-hooks/hooks/hooks.json', '{ this is not json')

    const result = scanFixture(fixture, { selection: ['claude-code'] })
    const resource = result.resources.find((candidate) => candidate.name === 'broken-hooks')

    expect(resource?.bundle).toBeUndefined()
    expect(result.problems).toEqual([
      expect.objectContaining({
        code: 'parse-error',
        severity: 'resource-broken',
        path: '~/.claude/plugins/broken-hooks/hooks/hooks.json',
      }),
    ])
  })

  it('omits the bundle when its walk passes the file cap', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    writeManifest(fixture, '.claude/plugins/big/.claude-plugin/plugin.json', { name: 'big' })
    writeSkill(fixture, '.claude/plugins/big/skills/one', 'one')
    writeSkill(fixture, '.claude/plugins/big/skills/two', 'two')

    const result = scanFixture(fixture, {
      selection: ['claude-code'],
      caps: { maxEntries: 10_000, maxFiles: 2, maxFileBytes: 1024 * 1024 },
    })
    const resource = result.resources.find((candidate) => candidate.name === 'big')

    expect(resource?.bundle).toBeUndefined()
    expect(result.problems).toContainEqual(expect.objectContaining({ code: 'too-large', severity: 'resource-broken' }))
  })

  it('does not read a vendor-managed pack as skills', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.codex')
    makeAvailable(fixture, '.cursor')
    writeSkill(fixture, '.codex/skills/vendor', 'vendor')
    writeSkill(fixture, '.cursor/skills-cursor/vendor', 'vendor')

    const result = scanFixture(fixture, { selection: ['codex', 'cursor'] })

    expect(result.installations.filter((installation) => installation.kind === 'skill')).toEqual([])
    expect(result.problems).toEqual([])
  })

  it('reads MCP through JSON, JSONC and TOML slices, and an empty file declares nothing', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.codex')
    makeAvailable(fixture, '.config/opencode')
    makeAvailable(fixture, '.copilot')
    fixture.write(
      '.codex/config.toml',
      '[mcp_servers.toml-one]\ncommand = "run"\n\n[mcp_servers.toml-two]\nurl = "https://example.test"\n',
    )
    fixture.write(
      '.config/opencode/opencode.jsonc',
      '{\n  // a comment JSON.parse would refuse\n  "mcp": { "servers": { "jsonc-one": { "type": "local", "command": ["run"] } } }\n}\n',
    )
    fixture.write('.copilot/mcp-config.json', '')
    fixture.write(
      'Library/Application Support/Code/User/mcp.json',
      JSON.stringify({ servers: { 'vscode-one': { type: 'stdio', command: 'run' } } }),
    )

    const result = scanFixture(fixture, { selection: ['codex', 'opencode', 'copilot-vscode'] })

    expect(result.agents.find((agent) => agent.agentId === 'codex')?.counts.mcp).toBe(2)
    expect(result.agents.find((agent) => agent.agentId === 'opencode')?.counts.mcp).toBe(1)
    expect(result.agents.find((agent) => agent.agentId === 'copilot-vscode')?.counts.mcp).toBe(1)
    expect(
      result.installations
        .filter((installation) => installation.kind === 'mcp')
        .map((row) => row.name)
        .sort(),
    ).toEqual(['jsonc-one', 'toml-one', 'toml-two', 'vscode-one'])
    expect(result.problems).toEqual([])
  })

  it('treats a comments-only JSONC config as empty rather than a parse error', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    fixture.write('.config/opencode/opencode.jsonc', '// nothing configured yet\n')

    const result = scanFixture(fixture, { selection: ['opencode'] })

    expect(result.agents[0]).toMatchObject({ kinds: { mcp: 'empty' }, counts: { mcp: 0 } })
    expect(result.problems).toEqual([])
  })

  it('reads opencode.json the way OpenCode does, with a comment and a trailing comma', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    fixture.write(
      '.config/opencode/opencode.json',
      // OpenCode parses both file names with a JSONC parser, so a file with a
      // comment and a trailing comma still loads its plugins and servers.
      '{\n  // my own server\n  "plugins": ["@scope/from-config"],\n  "mcp": { "servers": { "mine": { "type": "local", "command": ["run"] } } },\n}\n',
    )

    const result = scanFixture(fixture, { selection: ['opencode'] })

    expect(result.agents[0]).toMatchObject({ kinds: { plugin: 'ok', mcp: 'ok' }, counts: { plugin: 1, mcp: 1 } })
    expect(result.problems).toEqual([])
  })

  it('still calls opencode.json unreadable when JSONC cannot parse it either', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    fixture.write('.config/opencode/opencode.json', '{ "plugins": [},')

    const result = scanFixture(fixture, { selection: ['opencode'] })

    expect(result.agents[0]).toMatchObject({
      kinds: { plugin: 'unreadable', mcp: 'unreadable' },
      counts: { plugin: 0, mcp: 0 },
    })
    // One per source over that file: the plugin list, the deprecated `mcp`
    // shape and the current `mcp.servers`.
    expect(result.problems.map((problem) => problem.code)).toEqual(['parse-error', 'parse-error', 'parse-error'])
  })

  it('reads OpenCode plugins named in the config list as well as its module directory', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    fixture.write('.config/opencode/plugins/module.ts', 'export default {}\n')
    fixture.write(
      '.config/opencode/opencode.json',
      JSON.stringify({ plugins: ['@scope/from-config', './plugins/local.ts'] }),
    )

    const result = scanFixture(fixture, { selection: ['opencode'] })

    expect(result.agents[0]).toMatchObject({ kinds: { plugin: 'ok' }, counts: { plugin: 3 } })
    expect(
      result.installations
        .filter((row) => row.kind === 'plugin')
        .map((row) => row.name)
        .sort(),
    ).toEqual(['./plugins/local.ts', '@scope/from-config', 'module'])
    expect(result.problems).toEqual([])
  })

  it('lets the current OpenCode MCP shape outrank the deprecated one of the same name', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    fixture.write(
      '.config/opencode/opencode.json',
      JSON.stringify({
        mcp: {
          'shared-server': { type: 'local', command: ['legacy'] },
          servers: { 'shared-server': { type: 'local', command: ['current'] } },
        },
      }),
    )

    const result = scanFixture(fixture, { selection: ['opencode'] })
    const rows = result.installations.filter((row) => row.kind === 'mcp')

    expect(rows).toHaveLength(2)
    expect(rows.find((row) => row.sourceId === 'mcp-native-legacy-json')?.shadowedBy).toBe('mcp-native-json')
    expect(rows.find((row) => row.sourceId === 'mcp-native-json')?.shadowedBy).toBeUndefined()
    expect(result.agents[0]?.counts.mcp).toBe(1)
    expect(result.resources.find((resource) => resource.name === 'shared-server')?.mcp?.command).toBe('current')
  })

  it('scopes a malformed config to its own kind and leaves the agent’s other kinds alone', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    writeSkill(fixture, '.claude/skills/deploy', 'deploy', 'Ship a release.')
    fixture.write('.claude.json', '{ this is not json')

    const result = scanFixture(fixture, { selection: ['claude-code'] })

    expect(result.agents[0]).toMatchObject({
      kinds: { skill: 'ok', plugin: 'empty', mcp: 'unreadable' },
      counts: { skill: 1, plugin: 0, mcp: 0 },
    })
    expect(result.problems).toEqual([
      expect.objectContaining({
        code: 'parse-error',
        severity: 'kind-unavailable',
        path: '~/.claude.json',
      }),
    ])
  })
})
