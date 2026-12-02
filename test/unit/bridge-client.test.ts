import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  cancelScan,
  readAppState,
  revealInFinder,
  startScan,
  subscribeToScanProgress,
  writeSettings,
} from '../../src/renderer/src/bridge/client'
import type { Bridge } from '../../src/shared/ipc/bridge'
import type { DiagnosticRecord } from '../../src/shared/diagnostics'
import type { AppState } from '../../src/shared/ipc/state'

const state: AppState = {
  revision: 0,
  appVersion: '0.0.0',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: ['codex'] },
  availability: [],
  adapters: [],
  scan: null,
  lastScanOutcome: null,
  backups: [],
  backupsPruned: 0,
  recoveries: [],
}

/** A bridge whose replies are deliberately allowed to break the contract. */
const bridgeWith = (overrides: Record<string, unknown> = {}): Bridge =>
  ({
    app: {
      state: async () => ({ ok: true, data: state }),
      completeSetup: async () => ({ ok: true, data: null }),
    },
    scan: {
      start: async () => ({ ok: true, data: null }),
      cancel: async () => ({ ok: true, data: null }),
    },
    settings: { set: async () => ({ ok: true, data: null }) },
    system: { reveal: async () => ({ ok: true, data: null }) },
    diagnostics: { report: () => {} },
    onStateChanged: () => () => {},
    onScanProgress: () => () => {},
    ...overrides,
  }) as unknown as Bridge

describe('the renderer’s bridge client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns parsed data when the response matches its schema', async () => {
    vi.stubGlobal('harnspace', bridgeWith())

    await expect(readAppState()).resolves.toEqual({ ok: true, data: state })
  })

  it('reports a contract violation and returns it when the response does not parse', async () => {
    const report = vi.fn<(record: DiagnosticRecord) => void>()
    vi.stubGlobal(
      'harnspace',
      bridgeWith({ app: { state: async () => ({ ok: true, data: { revision: 'zero' } }) }, diagnostics: { report } }),
    )

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'contract-violation' } })
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'contract-violation',
        channel: 'app:state',
        issues: expect.arrayContaining([expect.objectContaining({ path: 'revision' })]),
      }),
    )
  })

  it('passes a typed rejection through unchanged', async () => {
    vi.stubGlobal('harnspace', bridgeWith({ app: { state: async () => ({ ok: false, error: { code: 'conflict' } }) } }))

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'conflict' } })
  })

  it('resolves internal and reports a renderer error when the call rejects, so nothing reaches the store', async () => {
    const report = vi.fn<(record: DiagnosticRecord) => void>()
    vi.stubGlobal(
      'harnspace',
      bridgeWith({ app: { state: () => Promise.reject(new Error('no handler')) }, diagnostics: { report } }),
    )

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'internal' } })
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'renderer-error', message: expect.stringContaining('no handler') }),
    )
  })

  it('resolves internal when the bridge was never exposed', async () => {
    vi.stubGlobal('harnspace', undefined)

    await expect(readAppState()).resolves.toEqual({ ok: false, error: { code: 'internal' } })
  })

  it('sends a Reveal as an identity and parses its null success', async () => {
    const reveal = vi.fn(async () => ({ ok: true, data: null }))
    vi.stubGlobal('harnspace', bridgeWith({ system: { reveal } }))
    const target = { kind: 'source' as const, agentId: 'claude-code' as const, sourceId: 'skills-native' }

    await expect(revealInFinder(target)).resolves.toEqual({ ok: true, data: null })
    expect(reveal).toHaveBeenCalledWith(target)
  })

  it('parses a setting write’s success as null', async () => {
    vi.stubGlobal('harnspace', bridgeWith({ settings: { set: async () => ({ ok: true, data: 'written' }) } }))

    await expect(writeSettings({ theme: 'dark' })).resolves.toEqual({
      ok: false,
      error: { code: 'contract-violation' },
    })
  })

  it('starts and cancels a scan through their channels', async () => {
    const start = vi.fn(async () => ({ ok: true, data: null }))
    const cancel = vi.fn(async () => ({ ok: true, data: null }))
    vi.stubGlobal('harnspace', bridgeWith({ scan: { start, cancel } }))

    await expect(startScan()).resolves.toEqual({ ok: true, data: null })
    await expect(cancelScan()).resolves.toEqual({ ok: true, data: null })
    expect(start).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('forwards scan progress through its subscription', () => {
    const listener = vi.fn()
    const unsubscribe = vi.fn()
    const onScanProgress = vi.fn(() => unsubscribe)
    vi.stubGlobal('harnspace', bridgeWith({ onScanProgress }))

    expect(subscribeToScanProgress(listener)).toBe(unsubscribe)
    expect(onScanProgress).toHaveBeenCalledWith(listener)
  })
})
