import { describe, expect, it } from 'vitest'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import { McpServerEntrySchema, type McpServerEntry } from '../../src/shared/mcp'
import type { AgentObservation, Installation, ParsedResource, ScanResult } from '../../src/shared/scan'
import { deriveMcpDetail, deriveMcpSurface } from '../../src/renderer/src/derive/mcp'

/**
 * The MCP section's derivation against the one pushed scan
 * (`docs/product/mcp-ux.md`): grouping by trimmed name, three presence states,
 * one cell per selected agent, a Broken entry still drawn, and a drill-down of
 * one panel per present agent with its own labels.
 */

const adapters: readonly AdapterDescriptor[] = [
  claudeCodeDescriptor,
  codexDescriptor,
  opencodeDescriptor,
  cursorDescriptor,
  copilotVscodeDescriptor,
]

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'empty', plugin: 'empty', mcp: 'ok' },
  counts: { skill: 0, plugin: 0, mcp: 1 },
  ...overrides,
})

const ALL_AGENTS: readonly AgentObservation[] = [
  observation(),
  observation({ agentId: 'codex' }),
  observation({ agentId: 'opencode' }),
  observation({ agentId: 'cursor' }),
  observation({ agentId: 'copilot-vscode' }),
]

const entry = (overrides: Partial<McpServerEntry> = {}): McpServerEntry =>
  McpServerEntrySchema.parse({
    name: 'github',
    transport: 'stdio',
    enablement: 'unknown',
    command: 'npx',
    args: ['-y', 'server'],
    extra: {},
    ...overrides,
  })

const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'mcp',
  sourceId: 'mcp-native',
  id: 'github',
  name: 'github',
  path: '~/.claude.json',
  mcp: entry(),
  ...overrides,
})

const installation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'mcp-native',
  role: 'native',
  kind: 'mcp',
  name: 'github',
  resourcePath: '~/.claude.json',
  resolvedPath: '/fixture/.claude.json',
  status: 'detected',
  ...overrides,
})

const scanOf = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: [...ALL_AGENTS],
  resources: [
    resource({
      name: 'GitHub',
      mcp: entry({ name: 'GitHub', env: { GITHUB_TOKEN: { kind: 'masked', digest: '7a1c' } } }),
    }),
    resource({
      agentId: 'codex',
      sourceId: 'mcp-native',
      path: '~/.codex/config.toml',
      mcp: entry({ headers: { Authorization: { kind: 'masked', digest: '9f2e' } } }),
    }),
  ],
  installations: [
    installation({ name: 'GitHub' }),
    installation({
      agentId: 'codex',
      sourceId: 'mcp-native',
      name: 'github',
      resourcePath: '~/.codex/config.toml',
      resolvedPath: '/fixture/.codex/config.toml',
    }),
  ],
  problems: [],
  counters: {
    filesRead: 2,
    sourcesRead: 2,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 2,
    shadowed: 0,
  },
  ...overrides,
})

const cellOf = (surface: ReturnType<typeof deriveMcpSurface>, key: string, agentId: string) => {
  if (surface.kind !== 'rows') throw new Error(`expected rows, got ${surface.kind}`)
  const row = surface.rows.find((candidate) => candidate.key === key)
  if (row === undefined) throw new Error(`no row for ${key}`)
  return row.cells.find((cell) => cell.agentId === agentId)
}

describe('the MCP table', () => {
  it('is the no-scan and no-agents states before there is an inventory', () => {
    expect(deriveMcpSurface(null, adapters)).toEqual({ kind: 'no-scan' })
    expect(deriveMcpSurface(scanOf({ agents: [], installations: [], resources: [] }), adapters)).toEqual({
      kind: 'no-agents',
    })
  })

  it('collapses case and whitespace into one row and keeps the first agent’s spelling', () => {
    const surface = deriveMcpSurface(scanOf({}), adapters)

    if (surface.kind !== 'rows') throw new Error(`expected rows, got ${surface.kind}`)
    expect(surface.rows).toHaveLength(1)
    expect(surface.rows[0]).toMatchObject({ key: 'github', name: 'GitHub', presentCount: 2, health: 'healthy' })
    expect(surface.columns.map((column) => column.agentId)).toEqual([
      'claude-code',
      'codex',
      'opencode',
      'cursor',
      'copilot-vscode',
    ])
  })

  it('orders columns and the winning spelling by the registry, not the scan order', () => {
    const surface = deriveMcpSurface(scanOf({ agents: [...ALL_AGENTS].reverse() }), adapters)

    if (surface.kind !== 'rows') throw new Error(`expected rows, got ${surface.kind}`)
    expect(surface.columns.map((column) => column.agentId)).toEqual([
      'claude-code',
      'codex',
      'opencode',
      'cursor',
      'copilot-vscode',
    ])
    expect(surface.rows[0]).toMatchObject({ key: 'github', name: 'GitHub' })
  })

  it('keeps absent and unknown apart, and draws transport per agent', () => {
    const unreadable = scanOf({
      agents: ALL_AGENTS.map((agent) =>
        agent.agentId === 'cursor'
          ? { ...agent, kinds: { ...agent.kinds, mcp: 'unreadable' }, counts: { ...agent.counts, mcp: 0 } }
          : agent,
      ),
    })
    const surface = deriveMcpSurface(unreadable, adapters)

    expect(cellOf(surface, 'github', 'claude-code')).toMatchObject({ presence: 'present', transport: 'stdio' })
    expect(cellOf(surface, 'github', 'codex')).toMatchObject({ presence: 'present', transport: 'stdio' })
    expect(cellOf(surface, 'github', 'opencode')).toMatchObject({ presence: 'absent' })
    expect(cellOf(surface, 'github', 'cursor')).toMatchObject({ presence: 'unknown' })
    expect(cellOf(surface, 'github', 'copilot-vscode')).toMatchObject({ presence: 'absent' })
    if (surface.kind !== 'rows') throw new Error(`expected rows, got ${surface.kind}`)
    expect(surface.rows[0]?.health).toBe('unknown')
  })

  it('draws a Broken entry with its problem and still counts it present', () => {
    const broken = scanOf({
      resources: [
        resource({
          name: 'sentry',
          mcp: entry({ name: 'sentry', transport: 'unknown', url: 'https://example.test' }),
        }),
      ],
      installations: [
        installation({
          name: 'sentry',
          status: 'broken',
          problem: {
            code: 'entry-invalid',
            severity: 'resource-broken',
            path: '~/.claude.json',
            entry: 'sentry',
            message: 'a url with no type is not a transport this agent loads',
          },
        }),
      ],
    })
    const surface = deriveMcpSurface(broken, adapters)

    expect(cellOf(surface, 'sentry', 'claude-code')).toMatchObject({
      presence: 'present',
      isBroken: true,
      problem: { code: 'entry-invalid' },
    })
    if (surface.kind !== 'rows') throw new Error(`expected rows, got ${surface.kind}`)
    expect(surface.rows[0]?.health).toBe('broken')
    expect(surface.rows[0]?.problems).toEqual([
      { agentId: 'claude-code', agentName: 'Claude Code', message: 'This entry is not valid for this agent.' },
    ])
  })

  it('does not draw a shadowed copy, so one agent contributes one entry', () => {
    const shadowed = scanOf({
      resources: [
        resource({
          agentId: 'opencode',
          sourceId: 'mcp-native-json',
          path: '~/.config/opencode/opencode.json',
          mcp: entry({ command: 'current' }),
        }),
      ],
      installations: [
        installation({
          agentId: 'opencode',
          sourceId: 'mcp-native-legacy-json',
          name: 'github',
          resourcePath: '~/.config/opencode/opencode.json',
          resolvedPath: '/fixture/.config/opencode/opencode.json',
          status: 'broken',
          shadowedBy: 'mcp-native-json',
        }),
        installation({
          agentId: 'opencode',
          sourceId: 'mcp-native-json',
          name: 'github',
          resourcePath: '~/.config/opencode/opencode.json',
          resolvedPath: '/fixture/.config/opencode/opencode.json',
        }),
      ],
    })
    const surface = deriveMcpSurface(shadowed, adapters)
    const cell = cellOf(surface, 'github', 'opencode')

    expect(cell).toMatchObject({ presence: 'present', sourceId: 'mcp-native-json', isBroken: false })
    expect(cell?.entry?.command).toBe('current')
    if (surface.kind !== 'rows') throw new Error(`expected rows, got ${surface.kind}`)
    expect(surface.rows[0]?.presentCount).toBe(1)
  })

  it('names every configuration file that was read when nothing is configured', () => {
    const surface = deriveMcpSurface(scanOf({ resources: [], installations: [] }), adapters)

    if (surface.kind !== 'empty') throw new Error(`expected empty, got ${surface.kind}`)
    expect(surface.sources.map((source) => `${source.agentId}:${source.sourceId}`)).toEqual([
      'claude-code:mcp-native',
      'codex:mcp-native',
      'opencode:mcp-native-legacy-json',
      'opencode:mcp-native-legacy-jsonc',
      'opencode:mcp-native-json',
      'opencode:mcp-native-jsonc',
      'cursor:mcp-native',
      'copilot-vscode:mcp-native-portable',
      'copilot-vscode:mcp-native-vscode',
    ])
    expect(surface.warnings).toEqual([])
  })

  it('carries an unreadable source as a warning, so the emptiness is not the only fact', () => {
    const surface = deriveMcpSurface(
      scanOf({
        agents: ALL_AGENTS.map((agent) =>
          agent.agentId === 'codex'
            ? { ...agent, kinds: { ...agent.kinds, mcp: 'unreadable' }, counts: { ...agent.counts, mcp: 0 } }
            : agent,
        ),
        resources: [],
        installations: [],
      }),
      adapters,
    )

    if (surface.kind !== 'empty') throw new Error(`expected empty, got ${surface.kind}`)
    expect(surface.warnings).toEqual([
      { source: expect.objectContaining({ agentId: 'codex', sourceId: 'mcp-native' }), reason: 'unreadable' },
    ])
  })

  it('contributes one warning per unreadable agent, not one per MCP source', () => {
    const surface = deriveMcpSurface(
      scanOf({
        agents: ALL_AGENTS.map((agent) =>
          agent.agentId === 'copilot-vscode'
            ? { ...agent, kinds: { ...agent.kinds, mcp: 'unreadable' }, counts: { ...agent.counts, mcp: 0 } }
            : agent,
        ),
        resources: [],
        installations: [],
      }),
      adapters,
    )

    if (surface.kind !== 'empty') throw new Error(`expected empty, got ${surface.kind}`)
    expect(surface.warnings).toHaveLength(1)
    expect(surface.warnings[0]?.source).toMatchObject({
      agentId: 'copilot-vscode',
      sourceId: 'mcp-native-portable',
    })
  })
})

describe('the MCP drill-down', () => {
  it('has one panel per present agent, in registry order, with its own labels', () => {
    const detail = deriveMcpDetail(scanOf({}), 'github', adapters)

    expect(detail).toMatchObject({ key: 'github', name: 'GitHub', agents: 2, total: 5 })
    expect(detail?.entries.map((panel) => panel.agentId)).toEqual(['claude-code', 'codex'])

    const codex = detail?.entries.find((panel) => panel.agentId === 'codex')
    expect(codex?.fields.find((field) => field.label === 'http_headers')?.value).toBe('Authorization=•••• 9f2e')
    expect(codex?.fields.find((field) => field.label === 'http_headers')?.isMasked).toBe(true)

    const claude = detail?.entries.find((panel) => panel.agentId === 'claude-code')
    expect(claude?.fields.find((field) => field.label === 'env')?.value).toBe('GITHUB_TOKEN=•••• 7a1c')
    expect(claude?.fields.find((field) => field.label === 'transport')?.value).toBe('stdio')
  })

  it('gives the snippet in the fixed order with the mask and digest intact', () => {
    const detail = deriveMcpDetail(scanOf({}), 'github', adapters)
    const claude = detail?.entries.find((panel) => panel.agentId === 'claude-code')

    expect(claude?.snippet).toBe(
      [
        '{',
        '  "transport": "stdio",',
        '  "enablement": "unknown",',
        '  "command": "npx",',
        '  "args": [',
        '    "-y",',
        '    "server"',
        '  ],',
        '  "env": {',
        '    "GITHUB_TOKEN": {',
        '      "kind": "masked",',
        '      "digest": "7a1c"',
        '    }',
        '  }',
        '}',
      ].join('\n'),
    )
  })

  it('labels Copilot’s VS Code shape from its own column, not the portable one', () => {
    const scan = scanOf({
      resources: [
        resource({
          agentId: 'copilot-vscode',
          sourceId: 'mcp-native-vscode',
          name: 'filesystem',
          path: '~/Library/Application Support/Code/User/mcp.json',
          mcp: entry({ name: 'filesystem', transport: 'unknown' }),
        }),
      ],
      installations: [
        installation({
          agentId: 'copilot-vscode',
          sourceId: 'mcp-native-vscode',
          name: 'filesystem',
          resourcePath: '~/Library/Application Support/Code/User/mcp.json',
          resolvedPath: '/fixture/Library/Application Support/Code/User/mcp.json',
          status: 'broken',
          problem: {
            code: 'entry-invalid',
            severity: 'resource-broken',
            path: '~/Library/Application Support/Code/User/mcp.json',
            entry: 'filesystem',
            message: 'the VS Code shape requires stdio, http or sse',
          },
        }),
      ],
    })
    const detail = deriveMcpDetail(scan, 'filesystem', adapters)
    const panel = detail?.entries[0]

    expect(panel?.fields.find((field) => field.label === '— not in the file')?.value).toBe('unknown')
    expect(panel?.isBroken).toBe(true)
  })

  it('names a same-agent shadowed copy on the panel that hides it', () => {
    const scan = scanOf({
      resources: [
        resource({
          agentId: 'opencode',
          sourceId: 'mcp-native-jsonc',
          path: '~/.config/opencode/opencode.jsonc',
          mcp: entry({ command: 'current' }),
        }),
      ],
      installations: [
        installation({
          agentId: 'opencode',
          sourceId: 'mcp-native-jsonc',
          resourcePath: '~/.config/opencode/opencode.jsonc',
          resolvedPath: '/fixture/.config/opencode/opencode.jsonc',
        }),
        installation({
          agentId: 'opencode',
          sourceId: 'mcp-native-legacy-json',
          resourcePath: '~/.config/opencode/opencode.json',
          resolvedPath: '/fixture/.config/opencode/opencode.json',
          shadowedBy: 'mcp-native-jsonc',
        }),
      ],
    })

    const detail = deriveMcpDetail(scan, 'github', adapters)

    expect(detail?.entries).toHaveLength(1)
    expect(detail?.entries[0]?.shadowedCopies).toEqual([
      {
        sourceId: 'mcp-native-legacy-json',
        path: '~/.config/opencode/opencode.json',
        precedencePath: '~/.config/opencode/opencode.jsonc',
      },
    ])
  })

  it('has no detail for a name no agent holds, and no panel for a shadowed copy', () => {
    expect(deriveMcpDetail(scanOf({}), 'missing', adapters)).toBeUndefined()

    const scan = scanOf({
      installations: [
        installation({
          agentId: 'opencode',
          sourceId: 'mcp-native-legacy-json',
          name: 'github',
          resourcePath: '~/.config/opencode/opencode.json',
          resolvedPath: '/fixture/.config/opencode/opencode.json',
          shadowedBy: 'mcp-native-json',
        }),
      ],
      resources: [],
    })
    expect(deriveMcpDetail(scan, 'github', adapters)).toBeUndefined()
  })

  it('gates the snippet and Copy on the adapter’s mcpView capability', () => {
    const noSnippet: AdapterDescriptor = {
      ...claudeCodeDescriptor,
      capabilities: { ...claudeCodeDescriptor.capabilities, mcpView: 'none' },
    }
    const detail = deriveMcpDetail(scanOf({}), 'github', [noSnippet, codexDescriptor])

    expect(detail?.entries.find((panel) => panel.agentId === 'claude-code')?.canShowSnippet).toBe(false)
    expect(detail?.entries.find((panel) => panel.agentId === 'codex')?.canShowSnippet).toBe(true)
  })
})
