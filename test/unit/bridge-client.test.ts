import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readAppState, writeSettings } from '../../src/renderer/src/bridge/client'
import type { Bridge } from '../../src/shared/ipc/bridge'
import type { AppState } from '../../src/shared/ipc/state'

const state: AppState = {
  revision: 0,
  appVersion: '0.0.0',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: ['codex'] },
  scan: null,
}

/** A bridge whose replies are deliberately allowed to break the contract. */
const bridgeWith = (overrides: Record<string, unknown> = {}): Bridge =>
  ({
    app: { state: async () => ({ ok: true, data: state }) },
    settings: { set: async () => ({ ok: true, data: null }) },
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

  it('parses a setting write’s success as null', async () => {
    vi.stubGlobal('agentHub', bridgeWith({ settings: { set: async () => ({ ok: true, data: 'written' }) } }))

    await expect(writeSettings({ theme: 'dark' })).resolves.toEqual({
      ok: false,
      error: { code: 'contract-violation' },
    })
  })
})
