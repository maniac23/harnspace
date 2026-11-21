import { afterEach, describe, expect, it } from 'vitest'

import { normaliserFor } from '../../src/main/adapters/mcp-normaliser'
import { resetScrubSet } from '../../src/main/diagnostics/scrub'
import type { SourceDescriptor } from '../../src/shared/adapters/types'
import { MCP_FIELD_LABELS, MCP_VSCODE_FIELD_LABELS, mcpSnippet, McpServerEntrySchema } from '../../src/shared/mcp'

const codexSource: SourceDescriptor = {
  id: 'mcp-native',
  kind: 'mcp',
  path: '~/.codex/config.toml',
  role: 'native',
  shape: 'file',
  format: 'toml',
  slice: 'mcp_servers',
}

const entry = normaliserFor('codex')(
  'github',
  {
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    cwd: '~/work',
    env: { GITHUB_TOKEN: 'literal-token', REF: '${TOKEN}' },
    http_headers: { Authorization: 'Bearer literal' },
    enabled: true,
    timeout: 30,
  },
  codexSource,
)

describe('the MCP snippet', () => {
  afterEach(resetScrubSet)

  it('renders the normalised entry with fields in the documented order', () => {
    expect(Object.keys(mcpSnippet(entry))).toEqual([
      'transport',
      'enablement',
      'command',
      'args',
      'cwd',
      'env',
      'headers',
      'extra',
    ])
  })

  it('carries the mask and the digest, so the snippet shows what the wire holds', () => {
    const snippet = mcpSnippet(entry)

    expect(snippet.env?.GITHUB_TOKEN).toEqual({
      kind: 'masked',
      digest: expect.stringMatching(/^[0-9a-f]{4}$/),
    })
    expect(snippet.env?.REF).toEqual({ kind: 'reference', value: '${TOKEN}' })
    expect(snippet.headers?.Authorization).toMatchObject({ kind: 'masked' })
  })

  it('omits empty optional fields and keeps rawType ahead of enablement', () => {
    const sparse = McpServerEntrySchema.parse({
      name: 'sparse',
      transport: 'stdio',
      rawType: 'sdk',
      command: 'run',
      enablement: 'unknown',
      extra: {},
    })

    expect(Object.keys(mcpSnippet(sparse))).toEqual(['transport', 'rawType', 'enablement', 'command'])
    expect(mcpSnippet(sparse).enablement).toBe('unknown')
  })

  it('serialises as JSON without losing the order', () => {
    const parsed = JSON.parse(JSON.stringify(mcpSnippet(entry))) as Record<string, unknown>

    expect(Object.keys(parsed)).toEqual([
      'transport',
      'enablement',
      'command',
      'args',
      'cwd',
      'env',
      'headers',
      'extra',
    ])
    expect(parsed.transport).toBe('stdio')
    expect(parsed.enablement).toBe('on')
  })

  it('labels each field with the agent’s own spelling', () => {
    expect(MCP_FIELD_LABELS.codex).toMatchObject({ env: 'env', headers: 'http_headers', cwd: 'cwd' })
    expect(MCP_FIELD_LABELS.opencode).toMatchObject({
      container: 'mcp.servers',
      command: 'command[0]',
      args: 'command[1:]',
      env: 'environment',
    })
    expect(MCP_FIELD_LABELS.cursor).toMatchObject({ envFile: 'envFile', cwd: '—' })
    expect(MCP_FIELD_LABELS['claude-code']).toMatchObject({
      enablement: 'projects[*].disabledMcpServers — not read',
    })
    expect(MCP_VSCODE_FIELD_LABELS).toMatchObject({ container: 'servers', envFile: 'envFile', cwd: 'cwd' })
  })
})
