import { afterEach, describe, expect, it } from 'vitest'

import { scan, type ScanOptions } from '../../src/main/scan/scan'
import type { Installation, ParsedResource } from '../../src/shared/scan'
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

/** A source root exists when any file under it does; an empty throwaway is enough. */
const makeAvailable = (fixture: FixtureHome, relative: string): void => {
  fixture.write(`${relative}/.keep`, '')
}

const mcpRows = (installations: readonly Installation[], agentId: string): Installation[] =>
  installations.filter((installation) => installation.agentId === agentId && installation.kind === 'mcp')

const mcpEntry = (resources: readonly ParsedResource[], name: string, agentId?: string): ParsedResource['mcp'] =>
  resources.find(
    (resource) =>
      resource.kind === 'mcp' && resource.name === name && (agentId === undefined || resource.agentId === agentId),
  )?.mcp

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('MCP entries through the scan', () => {
  it('marks only the entry the agent would skip as Broken and read the rest', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    fixture.write(
      '.claude.json',
      JSON.stringify({
        mcpServers: {
          working: { command: 'run' },
          'needs-type': { url: 'https://example.test' },
        },
      }),
    )

    const result = scanFixture(fixture, { selection: ['claude-code'] })
    const rows = mcpRows(result.installations, 'claude-code')

    expect(rows.find((row) => row.name === 'working')).toMatchObject({ status: 'detected' })
    expect(rows.find((row) => row.name === 'needs-type')).toMatchObject({
      status: 'broken',
      problem: { code: 'entry-invalid', severity: 'resource-broken', entry: 'needs-type' },
    })
    expect(result.problems).toEqual([
      expect.objectContaining({
        code: 'entry-invalid',
        severity: 'resource-broken',
        path: '~/.claude.json',
        entry: 'needs-type',
      }),
    ])
    expect(result.agents[0]).toMatchObject({ kinds: { mcp: 'ok' }, counts: { mcp: 2 } })
    expect(mcpEntry(result.resources, 'needs-type')?.transport).toBe('unknown')
    expect(() => ScanResultSchema.parse(result)).not.toThrow()
  })

  it('rejects command and url together for Codex and Cursor, and keeps their other entries', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.codex')
    makeAvailable(fixture, '.cursor')
    fixture.write(
      '.codex/config.toml',
      '[mcp_servers.good]\ncommand = "run"\n\n[mcp_servers.both]\ncommand = "run"\nurl = "https://example.test"\n',
    )
    fixture.write(
      '.cursor/mcp.json',
      JSON.stringify({
        mcpServers: {
          good: { command: 'run' },
          both: { command: 'run', url: 'https://example.test' },
        },
      }),
    )

    const result = scanFixture(fixture, { selection: ['codex', 'cursor'] })

    expect(result.problems.filter((problem) => problem.code === 'entry-invalid')).toHaveLength(2)
    expect(mcpRows(result.installations, 'codex').find((row) => row.name === 'both')).toMatchObject({
      status: 'broken',
    })
    expect(mcpRows(result.installations, 'cursor').find((row) => row.name === 'both')).toMatchObject({
      status: 'broken',
    })
    expect(mcpRows(result.installations, 'codex').find((row) => row.name === 'good')).toMatchObject({
      status: 'detected',
    })
    expect(mcpRows(result.installations, 'cursor').find((row) => row.name === 'good')).toMatchObject({
      status: 'detected',
    })
  })

  it('treats a whitespace-only config as empty rather than a parse error', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    fixture.write('.claude.json', '  \n\t\n')

    const result = scanFixture(fixture, { selection: ['claude-code'] })

    expect(result.agents[0]).toMatchObject({ kinds: { mcp: 'empty' }, counts: { mcp: 0 } })
    expect(result.problems).toEqual([])
  })

  it('keeps every literal env and header value out of the scan result', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    fixture.write(
      '.claude.json',
      JSON.stringify({
        mcpServers: {
          server: {
            command: 'run',
            env: { TOKEN: 'literal-env-secret' },
            headers: { Authorization: 'Bearer literal-header' },
          },
        },
      }),
    )

    const result = scanFixture(fixture, { selection: ['claude-code'] })
    const serialised = JSON.stringify(result)

    expect(serialised).not.toContain('literal-env-secret')
    expect(serialised).not.toContain('Bearer literal-header')
    expect(mcpEntry(result.resources, 'server')?.env?.TOKEN).toEqual({
      kind: 'masked',
      digest: expect.stringMatching(/^[0-9a-f]{4}$/),
    })
    expect(mcpEntry(result.resources, 'server')?.headers?.Authorization).toMatchObject({ kind: 'masked' })
  })

  it('yields unknown with entry-invalid for sdk in Claude Code, and only rawType in Cursor', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.claude')
    makeAvailable(fixture, '.cursor')
    fixture.write('.claude.json', JSON.stringify({ mcpServers: { sdk: { type: 'sdk', command: 'run' } } }))
    fixture.write('.cursor/mcp.json', JSON.stringify({ mcpServers: { sdk: { type: 'sdk', command: 'run' } } }))

    const result = scanFixture(fixture, { selection: ['claude-code', 'cursor'] })

    expect(mcpEntry(result.resources, 'sdk', 'claude-code')).toMatchObject({
      transport: 'unknown',
      rawType: 'sdk',
    })
    expect(mcpRows(result.installations, 'claude-code')[0]).toMatchObject({
      status: 'broken',
      problem: { code: 'entry-invalid' },
    })
    expect(mcpEntry(result.resources, 'sdk', 'cursor')).toMatchObject({
      transport: 'stdio',
      rawType: 'sdk',
    })
    expect(mcpRows(result.installations, 'cursor')[0]).toMatchObject({ status: 'detected' })
    expect(result.problems.filter((problem) => problem.code === 'entry-invalid')).toHaveLength(1)
  })

  it('does not break the drawn entry when a shadowed source holds an invalid one of the same name', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.config/opencode')
    fixture.write(
      '.config/opencode/opencode.json',
      JSON.stringify({
        mcp: {
          shared: { type: 'sdk', command: ['legacy'] },
          servers: { shared: { type: 'local', command: ['current'] } },
        },
      }),
    )

    const result = scanFixture(fixture, { selection: ['opencode'] })
    const rows = mcpRows(result.installations, 'opencode')
    const drawn = rows.find((row) => row.sourceId === 'mcp-native-json')
    const shadowed = rows.find((row) => row.sourceId === 'mcp-native-legacy-json')

    expect(shadowed).toMatchObject({ status: 'broken', shadowedBy: 'mcp-native-json' })
    expect(drawn).toMatchObject({ status: 'detected' })
    expect(drawn?.problem).toBeUndefined()
    expect(mcpEntry(result.resources, 'shared')?.command).toBe('current')
    expect(result.problems.filter((problem) => problem.code === 'entry-invalid')).toHaveLength(1)
  })

  it('derives Copilot transport by its portable rule and its VS Code rule separately', () => {
    const fixture = fixtureHome()
    makeAvailable(fixture, '.copilot')
    makeAvailable(fixture, 'Library/Application Support/Code')
    fixture.write(
      '.copilot/mcp-config.json',
      JSON.stringify({
        mcpServers: {
          'portable-command': { command: 'run' },
          'portable-url': { url: 'https://example.test' },
        },
      }),
    )
    fixture.write(
      'Library/Application Support/Code/User/mcp.json',
      JSON.stringify({
        servers: {
          'vscode-command': { command: 'run' },
          'vscode-sse': { type: 'sse', url: 'https://example.test' },
          'vscode-local': { type: 'local', command: 'run' },
        },
      }),
    )

    const result = scanFixture(fixture, { selection: ['copilot-vscode'] })

    expect(mcpEntry(result.resources, 'portable-command')?.transport).toBe('stdio')
    expect(mcpEntry(result.resources, 'portable-url')?.transport).toBe('http')
    expect(mcpEntry(result.resources, 'vscode-sse')?.transport).toBe('sse')
    expect(mcpEntry(result.resources, 'vscode-command')?.transport).toBe('unknown')
    expect(mcpEntry(result.resources, 'vscode-local')?.transport).toBe('unknown')

    expect(result.problems.filter((problem) => problem.code === 'entry-invalid')).toHaveLength(2)
    expect(mcpRows(result.installations, 'copilot-vscode').filter((row) => row.status === 'broken')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'vscode-command' }),
        expect.objectContaining({ name: 'vscode-local' }),
      ]),
    )
  })
})
