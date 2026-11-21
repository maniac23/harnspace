import { describe, expect, it } from 'vitest'

import { normaliserFor } from '../../src/main/adapters/mcp-normaliser'
import type { AgentId } from '../../src/shared/agents'
import type { SourceDescriptor } from '../../src/shared/adapters/types'
import { McpServerEntrySchema } from '../../src/shared/mcp'

const mcpSource = (slice = 'mcpServers'): SourceDescriptor => ({
  id: 'mcp',
  kind: 'mcp',
  path: '~/.config/mcp.json',
  role: 'native',
  shape: 'file',
  format: 'json',
  slice,
})

const normaliseWith = (agentId: AgentId, source: SourceDescriptor = mcpSource()) => {
  const normalise = normaliserFor(agentId)
  return (name: string, raw: unknown) => normalise(name, raw, source)
}

const claude = normaliseWith('claude-code')
const codex = normaliseWith('codex')
const opencode = normaliseWith('opencode')
const cursor = normaliseWith('cursor')
const copilot = normaliseWith('copilot-vscode')

describe('the MCP normaliser', () => {
  it('derives transport by each agent’s own rule from the same shape', () => {
    const remote = { url: 'https://example.test' }

    expect(claude('remote', remote).transport).toBe('unknown')
    expect(cursor('remote', remote).transport).toBe('http')
    expect(codex('remote', remote).transport).toBe('http')
    expect(opencode('remote', { type: 'remote', ...remote }).transport).toBe('http')
    expect(copilot('remote', remote).transport).toBe('http')

    expect(claude('local', { command: 'run' }).transport).toBe('stdio')
    expect(cursor('both', { command: 'run', url: 'https://example.test' }).transport).toBe('unknown')
    expect(codex('both', { command: 'run', url: 'https://example.test' }).transport).toBe('unknown')
    expect(opencode('sdk', { type: 'sdk' }).transport).toBe('unknown')
    expect(copilot('sdk', { type: 'sdk' }).transport).toBe('unknown')
  })

  it('carries the file’s own type in rawType even when the rule ignores it', () => {
    const entry = cursor('server', { type: 'sse', command: 'run' })

    expect(entry.transport).toBe('stdio')
    expect(entry.rawType).toBe('sse')
  })

  it('maps each agent’s field names and enablement', () => {
    const codexEntry = codex('codex-server', {
      command: 'run',
      http_headers: { Authorization: 'Bearer literal-token' },
      enabled: false,
    })
    expect(codexEntry.headers?.Authorization).toEqual({
      kind: 'masked',
      digest: expect.stringMatching(/^[0-9a-f]{4}$/),
    })
    expect(codexEntry.enablement).toBe('off')

    const opencodeEntry = opencode('opencode-server', {
      type: 'local',
      command: ['run', '--flag'],
      environment: { TOKEN: 'literal-token' },
      disabled: true,
    })
    expect(opencodeEntry).toMatchObject({ command: 'run', args: ['--flag'], enablement: 'off' })
    expect(opencodeEntry.env?.TOKEN).toMatchObject({ kind: 'masked' })

    expect(opencode('legacy', { type: 'local', command: ['run'], enabled: false }).enablement).toBe('off')
    expect(cursor('cursor', { command: 'run', envFile: '.env' }).envFile).toBe('.env')
    expect(claude('claude', { command: 'run' }).enablement).toBe('unknown')
    expect(copilot('copilot', { command: 'run' }).enablement).toBe('unknown')
  })

  it('masks every literal without masking a reference, and keeps equal values comparable', () => {
    const entry = codex('server', {
      env: { FIRST: 'same-secret', SECOND: 'same-secret', THIRD: 'other-secret', REF: '${TOKEN}' },
    })

    expect(entry.env?.FIRST).toEqual({ kind: 'masked', digest: expect.any(String) })
    expect(entry.env?.FIRST).toEqual(entry.env?.SECOND)
    expect(entry.env?.FIRST).not.toEqual(entry.env?.THIRD)
    expect(entry.env?.REF).toEqual({ kind: 'reference', value: '${TOKEN}' })
  })

  it('gives one literal the same digest across agents', () => {
    const claudeEntry = claude('server', { command: 'run', env: { TOKEN: 'shared-secret' } })
    const codexEntry = codex('server', { command: 'run', env: { TOKEN: 'shared-secret' } })

    expect(claudeEntry.env?.TOKEN).toEqual(codexEntry.env?.TOKEN)
  })

  it('masks extra strings unless their key is structural, at any depth', () => {
    const entry = claude('server', {
      command: 'run',
      tools: ['read', 'write'],
      oauth: { client_secret: 'secret', scopes: ['repo'] },
      timeout: 30,
      alwaysLoad: true,
    })

    expect(entry.extra.tools).toEqual([
      { kind: 'shown', value: 'read' },
      { kind: 'shown', value: 'write' },
    ])
    expect(entry.extra.oauth).toMatchObject({
      client_secret: { kind: 'masked' },
      scopes: [{ kind: 'shown', value: 'repo' }],
    })
    expect(entry.extra.timeout).toBe(30)
    expect(entry.extra.alwaysLoad).toBe(true)
  })

  it('shows the values under a structural extra key at any depth', () => {
    const entry = codex('server', {
      command: 'run',
      env_vars: ['A_TOKEN'],
      env_http_headers: { Authorization: 'MY_TOKEN' },
    })

    expect(entry.extra.env_vars).toEqual([{ kind: 'shown', value: 'A_TOKEN' }])
    expect(entry.extra.env_http_headers).toEqual({
      Authorization: { kind: 'shown', value: 'MY_TOKEN' },
    })
  })

  it('masks a non-string env value rather than turning it into a shown string', () => {
    const entry = cursor('server', { command: 'run', env: { DEBUG: true, PORT: 8787 } })

    expect(entry.env?.DEBUG).toMatchObject({ kind: 'masked' })
    expect(entry.env?.PORT).toMatchObject({ kind: 'masked' })
  })

  it('keeps a recognised key whose value has the wrong shape in extra', () => {
    const entry = claude('server', { command: 42, env: 'not-a-record', args: 'nope' })

    expect(entry.command).toBeUndefined()
    expect(entry.args).toBeUndefined()
    expect(entry.extra).toMatchObject({
      command: 42,
      env: { kind: 'masked' },
      args: { kind: 'shown', value: 'nope' },
    })
  })

  it('does not let an allowlisted key’s allowance reach a nested object', () => {
    const entry = claude('server', { command: 'run', tools: { oauth: { client_secret: 'nested-secret' } } })

    expect(entry.extra.tools).toMatchObject({
      oauth: { client_secret: { kind: 'masked' } },
    })
  })

  it('keeps an OpenCode argv that holds a non-string in extra instead of dropping it', () => {
    const entry = opencode('server', { type: 'local', command: ['run', 123] })

    expect(entry.command).toBeUndefined()
    expect(entry.args).toBeUndefined()
    expect(entry.extra.command).toEqual([{ kind: 'shown', value: 'run' }, 123])
  })

  it('produces a wire entry the schema accepts, and nothing that could leak a literal', () => {
    const entry = claude('server', {
      type: 'stdio',
      command: 'run',
      args: ['--token', 'embedded'],
      env: { TOKEN: 'literal', REF: '${TOKEN}' },
    })

    expect(() => McpServerEntrySchema.parse(entry)).not.toThrow()
    expect(McpServerEntrySchema.safeParse({ ...entry, env: { TOKEN: 'literal' } }).success).toBe(false)
    expect(McpServerEntrySchema.safeParse({ ...entry, extra: { oauth: { client_secret: 'literal' } } }).success).toBe(
      false,
    )
  })

  it('keeps every interpolation syntax verbatim in a masked position and in a shown one', () => {
    const references = [
      '${VAR}',
      '${VAR:-default}',
      '$VAR',
      '${env:NAME}',
      '${userHome}',
      '${workspaceFolder}',
      '${input:pick}',
      '${command:run}',
      '{env:VAR}',
      '{file:path}',
    ]

    for (const reference of references) {
      const entry = codex('server', {
        command: 'run',
        env: { VALUE: reference },
        http_headers: { Authorization: reference },
        oauth: { token: reference },
      })

      expect(entry.env?.VALUE).toEqual({ kind: 'reference', value: reference })
      expect(entry.headers?.Authorization).toEqual({ kind: 'reference', value: reference })
      expect(entry.extra.oauth).toEqual({ token: { kind: 'reference', value: reference } })
    }

    const shown = cursor('server', {
      command: 'run',
      args: ['--url', '${VAR}'],
      url: '${VAR}',
    })
    expect(shown.args).toEqual(['--url', '${VAR}'])
    expect(shown.url).toBe('${VAR}')
  })

  it('keeps a type field the agent ignores visible without making the entry invalid', () => {
    const entry = codex('server', { type: 'http', command: 'run' })

    expect(entry.transport).toBe('stdio')
    expect(entry.rawType).toBe('http')
  })
})
