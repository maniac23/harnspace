import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readAppState, revealInFinder, writeSettings } from '../../src/renderer/src/bridge/client'
import type { Bridge } from '../../src/shared/ipc/bridge'
import type { AppState } from '../../src/shared/ipc/state'

const state: AppState = {
  revision: 0,
  appVersion: '0.0.0',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: ['codex'] },
  adapters: [],
  scan: null,
}

/** A bridge whose replies are deliberately allowed to break the contract. */
const bridgeWith = (overrides: Record<string, unknown> = {}): Bridge =>
  ({
    app: { state: async () => ({ ok: true, data: state }) },
    settings: { set: async () => ({ ok: true, data: null }) },
    system: { reveal: async () => ({ ok: true, data: null }) },
    onStateChanged: () => () => {},
    ...overrides,
  }) as unknown as Bridge

describe('the renderer’s bridge client', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns parsed data when the response matches its schema', async () => {
    vi.stubGlobal('agentHub', bridgeWith())

    await expect(readAppState()).resolves.toEqual({ ok: true, data: state })
  })

  it('reports a contract violation and returns it when the response does not parse', async () => {
    vi.stubGlobal('agentHub', bridgeWith({ app: { state: async () => ({ ok: true, data: { revision: 'zero' } }) } }))

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'contract-violation' } })
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('app:state'),
      expect.arrayContaining([expect.objectContaining({ path: 'revision' })]),
    )
  })

  it('passes a typed rejection through unchanged', async () => {
    vi.stubGlobal('agentHub', bridgeWith({ app: { state: async () => ({ ok: false, error: { code: 'conflict' } }) } }))

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'conflict' } })
  })

  it('resolves internal and reports it when the call rejects, so nothing reaches the store', async () => {
    vi.stubGlobal('agentHub', bridgeWith({ app: { state: () => Promise.reject(new Error('no handler')) } }))

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'internal' } })
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('no handler'))
  })

  it('resolves internal when the bridge was never exposed', async () => {
    vi.stubGlobal('agentHub', undefined)

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'internal' } })
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('not exposed'))
  })

  it('sends a Reveal as an identity and parses its null success', async () => {
    const reveal = vi.fn(async () => ({ ok: true, data: null }))
    vi.stubGlobal('agentHub', bridgeWith({ system: { reveal } }))
    const target = { kind: 'source' as const, agentId: 'claude-code' as const, sourceId: 'skills-native' }

    await expect(revealInFinder(target)).resolves.toEqual({ ok: true, data: null })
    expect(reveal).toHaveBeenCalledWith(target)
  })

  it('parses a setting write’s success as null', async () => {
    vi.stubGlobal('agentHub', bridgeWith({ settings: { set: async () => ({ ok: true, data: 'written' }) } }))

    await expect(writeSettings({ theme: 'dark' })).resolves.toEqual({
      ok: false,
      error: { code: 'contract-violation' },
    })
  })
})
