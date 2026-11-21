import { describe, expect, it } from 'vitest'

import { McpServerEntrySchema, mcpClipboardJson, mcpSnippetJson } from '../../src/shared/mcp'

/**
 * `mcp.md`'s two outbound forms: the snippet the drill-down shows, with the
 * digest, and Copy as JSON, where a mask is `<hidden>`. Both are fixed-order,
 * two-space and JSON-shaped; the clipboard ends with a newline because the
 * destination is a file a human edits.
 */

const entry = McpServerEntrySchema.parse({
  name: 'github',
  transport: 'stdio',
  enablement: 'on',
  command: 'npx',
  args: ['-y', '@modelcontextprotocol/server-github'],
  env: { GITHUB_TOKEN: { kind: 'masked', digest: '7a1c' }, REF: { kind: 'reference', value: '${TOKEN}' } },
  headers: { Authorization: { kind: 'masked', digest: '9f2e' } },
  extra: {
    timeout: 30,
    env_vars: { SHARED: { kind: 'shown', value: 'MY_VAR' } },
    oauth: { client_secret: { kind: 'masked', digest: 'aa11' } },
    flags: [true, null, { kind: 'reference', value: '${TOKEN}' }],
  },
})

describe('Copy as JSON', () => {
  it('is a one-entry map keyed by the name the file used, two-space, newline-terminated', () => {
    const text = mcpClipboardJson(entry)

    expect(text.endsWith('\n')).toBe(true)
    expect(JSON.parse(text)).toEqual({
      github: {
        transport: 'stdio',
        enablement: 'on',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: { GITHUB_TOKEN: '<hidden>', REF: '${TOKEN}' },
        headers: { Authorization: '<hidden>' },
        extra: {
          timeout: 30,
          env_vars: { SHARED: 'MY_VAR' },
          oauth: { client_secret: '<hidden>' },
          flags: [true, null, '${TOKEN}'],
        },
      },
    })

    expect(text.split('\n')[1]).toBe('  "github": {')
    expect(text).not.toContain('7a1c')
    expect(text).not.toContain('9f2e')
    expect(text).not.toContain('aa11')
  })

  it('keeps the fixed field order and drops the fields the entry does not have', () => {
    const sparse = McpServerEntrySchema.parse({
      name: 'sparse',
      transport: 'http',
      url: 'https://example.test/mcp',
      enablement: 'unknown',
      extra: {},
    })
    const parsed = JSON.parse(mcpClipboardJson(sparse)) as Record<string, Record<string, unknown>>

    expect(Object.keys(parsed.sparse ?? {})).toEqual(['transport', 'enablement', 'url'])
    expect(mcpClipboardJson(sparse)).toBe(
      [
        '{',
        '  "sparse": {',
        '    "transport": "http",',
        '    "enablement": "unknown",',
        '    "url": "https://example.test/mcp"',
        '  }',
        '}',
        '',
      ].join('\n'),
    )
  })

  it('leaves the snippet’s digest in place, because the screen compares masks', () => {
    const snippet = JSON.parse(mcpSnippetJson(entry)) as Record<string, unknown>

    expect(snippet.env).toEqual({
      GITHUB_TOKEN: { kind: 'masked', digest: '7a1c' },
      REF: { kind: 'reference', value: '${TOKEN}' },
    })
    expect(mcpSnippetJson(entry)).toContain('"kind": "masked"')
  })
})
