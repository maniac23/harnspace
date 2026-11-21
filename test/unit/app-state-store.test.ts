import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import type { AppState } from '../../src/shared/ipc/state'
import type { Installation } from '../../src/shared/scan'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { installation } from '../support/scan-fixtures'

const stateAt = (revision: number): AppState => ({
  revision,
  appVersion: '1.2.3',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: ['codex'] },
  adapters: [],
  scan: {
    generation: 1,
    startedAt: '2026-11-18T09:00:00.000Z',
    completedAt: '2026-11-18T09:00:01.000Z',
    agents: [
      {
        agentId: 'codex',
        available: true,
        kinds: { skill: 'ok', plugin: 'empty', mcp: 'ok' },
        counts: { skill: 2, plugin: 0, mcp: 1 },
      },
      {
        agentId: 'opencode',
        available: false,
        kinds: { skill: 'unavailable', plugin: 'unavailable', mcp: 'unavailable' },
        counts: { skill: 0, plugin: 0, mcp: 0 },
      },
    ],
    resources: [],
    installations: [],
    problems: [],
    counters: {
      filesRead: 12,
      sourcesRead: 3,
      sourcesAbsent: 3,
      sourcesUnreadable: 0,
      installationsProduced: 3,
      shadowed: 0,
    },
  },
})

const withInstallations = (revision: number, installations: Installation[]): AppState => {
  const state = stateAt(revision)
  if (state.scan === null) throw new Error('the fixture state always has a scan')
  return { ...state, scan: { ...state.scan, installations } }
}

describe('the renderer store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('applies a push whose revision is greater', () => {
    const store = useAppStateStore()

    expect(store.ingest(stateAt(1))).toBe(true)
    expect(store.ingest(stateAt(2))).toBe(true)
    expect(store.state?.revision).toBe(2)
  })

  it('ignores a push that is not newer, so a late arrival cannot undo a newer one', () => {
    const store = useAppStateStore()
    store.ingest(stateAt(2))

    expect(store.ingest(stateAt(2))).toBe(false)
    expect(store.ingest(stateAt(1))).toBe(false)
    expect(store.state?.revision).toBe(2)
  })

  it('reports a contract violation and leaves the store untouched', () => {
    const store = useAppStateStore()
    store.ingest(stateAt(1))

    expect(store.ingest({ revision: 2, appVersion: '1.2.3' })).toBe(false)
    expect(store.state).toEqual(stateAt(1))
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('app:state-changed'),
      expect.arrayContaining([expect.objectContaining({ path: 'settings' })]),
    )
  })

  it('derives counts and availability from the scan, and zeroes before one arrives', () => {
    const store = useAppStateStore()

    expect(store.counts).toEqual({ skill: 0, plugin: 0, mcp: 0 })
    expect(store.availableAgentCount).toBe(0)

    store.ingest(stateAt(1))

    expect(store.counts).toEqual({ skill: 2, plugin: 0, mcp: 1 })
    expect(store.availableAgentCount).toBe(1)
    expect(store.appVersion).toBe('1.2.3')
  })

  it('derives attention from the scan, from no-scan through clear to conditions', () => {
    const store = useAppStateStore()

    expect(store.attention).toEqual({ kind: 'no-scan' })

    store.ingest(stateAt(1))
    expect(store.attention).toEqual({ kind: 'clear' })

    expect(store.ingest(withInstallations(2, [installation({ agentId: 'codex', status: 'drifted' })]))).toBe(true)
    expect(store.attention).toEqual({
      kind: 'conditions',
      rows: [expect.objectContaining({ name: 'deploy', status: 'drifted', agentName: 'codex' })],
    })
  })

  it('subscribes once, reads the boot state, then follows pushes', async () => {
    const store = useAppStateStore()
    const listeners: ((state: AppState) => void)[] = []
    let stateReads = 0

    vi.stubGlobal('agentHub', {
      app: {
        state: async () => {
          stateReads += 1
          return { ok: true, data: stateAt(1) }
        },
      },
      settings: { set: async () => ({ ok: true, data: null }) },
      onStateChanged: (listener: (state: AppState) => void) => {
        listeners.push(listener)
        return () => {}
      },
    })

    await store.start()
    await store.start()
    expect(store.state?.revision).toBe(1)
    listeners[0]?.(stateAt(2))

    expect(stateReads).toBe(1)
    expect(listeners).toHaveLength(1)
    expect(store.state?.revision).toBe(2)
    expect(console.error).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('refuses a malformed boot reply, reports it, and leaves the store empty', async () => {
    const store = useAppStateStore()

    vi.stubGlobal('agentHub', {
      app: { state: async () => ({ ok: true, data: { revision: 2, appVersion: '1.2.3' } }) },
      settings: { set: async () => ({ ok: true, data: null }) },
      onStateChanged: () => () => {},
    })

    await store.start()

    expect(store.state).toBeNull()
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('app:state'),
      expect.arrayContaining([expect.objectContaining({ path: 'settings' })]),
    )
    vi.unstubAllGlobals()
  })
})
