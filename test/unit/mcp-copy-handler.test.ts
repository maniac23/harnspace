import { afterEach, describe, expect, it, vi } from 'vitest'

import { TRUSTED_SENDER, createCompositionFixture } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `mcp:copyJson` through the composition the launch builds (`ipc.md`, `mcp.md`):
 * main resolves the identity from the index, composes the masked one-entry map
 * and owns the clipboard. The renderer never sends a path or receives a literal
 * secret, so the fixture proves the secret exists only in the config file.
 */

const homes: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  homes.push(home)
  return home
}

afterEach(() => {
  for (const home of homes.splice(0)) home.dispose()
})

const claudeHome = (): FixtureHome => {
  const home = fixtureHome()
  home.write('.claude/.keep', '')
  home.write(
    '.claude.json',
    JSON.stringify({
      mcpServers: {
        GitHub: {
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github'],
          env: { GITHUB_TOKEN: 'literal-env-secret' },
        },
      },
    }),
  )
  return home
}

describe('mcp:copyJson', () => {
  it('writes one masked entry, keyed by the name the file used, with a trailing newline', async () => {
    const written: string[] = []
    const fixture = createCompositionFixture('harnspace-mcp-copy-', {
      home: claudeHome(),
      writeClipboard: (text) => written.push(text),
    })

    try {
      const { invoke } = fixture.open()
      const result = await invoke('mcp:copyJson', { agentId: 'claude-code', name: 'GitHub' }, TRUSTED_SENDER)

      expect(result).toEqual({ ok: true, data: null })
      expect(written).toHaveLength(1)

      const text = written[0] ?? ''
      expect(text.endsWith('\n')).toBe(true)
      expect(text).not.toContain('literal-env-secret')
      expect(JSON.parse(text)).toEqual({
        GitHub: {
          transport: 'stdio',
          enablement: 'unknown',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github'],
          env: { GITHUB_TOKEN: '<hidden>' },
        },
      })
    } finally {
      fixture.dispose()
    }
  })

  it('resolves the identity case-insensitively and refuses one that is not in the index', async () => {
    const writeClipboard = vi.fn()
    const fixture = createCompositionFixture('harnspace-mcp-copy-', {
      home: claudeHome(),
      writeClipboard,
    })

    try {
      const { invoke } = fixture.open()

      await expect(
        invoke('mcp:copyJson', { agentId: 'claude-code', name: 'github ' }, TRUSTED_SENDER),
      ).resolves.toEqual({ ok: true, data: null })
      expect(writeClipboard).toHaveBeenCalledTimes(1)

      await expect(
        invoke('mcp:copyJson', { agentId: 'claude-code', name: 'missing' }, TRUSTED_SENDER),
      ).resolves.toEqual({ ok: false, error: { code: 'not-found' } })
      expect(writeClipboard).toHaveBeenCalledTimes(1)
    } finally {
      fixture.dispose()
    }
  })

  it('validates the request strictly, so an unknown key never reaches the clipboard', async () => {
    const writeClipboard = vi.fn()
    const fixture = createCompositionFixture('harnspace-mcp-copy-', {
      home: claudeHome(),
      writeClipboard,
    })

    try {
      const { invoke } = fixture.open()
      const result = await invoke(
        'mcp:copyJson',
        { agentId: 'claude-code', name: 'GitHub', value: 'literal-env-secret' },
        TRUSTED_SENDER,
      )

      expect(result).toEqual({ ok: false, error: { code: 'invalid-request' } })
      expect(writeClipboard).not.toHaveBeenCalled()
    } finally {
      fixture.dispose()
    }
  })
})
