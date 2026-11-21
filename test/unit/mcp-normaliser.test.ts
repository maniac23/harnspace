import { describe, expect, it } from 'vitest'

import { normaliserFor } from '../../src/main/adapters/mcp-normaliser'
import { McpServerEntrySchema } from '../../src/shared/mcp'

const claude = normaliserFor('claude-code')
const codex = normaliserFor('codex')
const opencode = normaliserFor('opencode')
const cursor = normaliserFor('cursor')
const copilot = normaliserFor('copilot-vscode')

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

  it('produces a wire entry the schema accepts, and nothing that could leak a literal', () => {
    const entry = claude('server', {
      type: 'stdio',
      command: 'run',
      args: ['--token', 'embedded'],
      env: { TOKEN: 'literal', REF: '${TOKEN}' },
    })

    expect(() => McpServerEntrySchema.parse(entry)).not.toThrow()
    expect(McpServerEntrySchema.safeParse({ ...entry, env: { TOKEN: 'literal' } }).success).toBe(false)
  })
})
