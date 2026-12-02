import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import type { DiagnosticRecord } from '../../src/shared/diagnostics'
import type { AppState } from '../../src/shared/ipc/state'
import type { Installation } from '../../src/shared/scan'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { installation } from '../support/scan-fixtures'

const stateAt = (revision: number): AppState => ({
  revision,
  appVersion: '1.2.3',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: ['codex'] },
  availability: [
    { agentId: 'codex', isAvailable: true },
    { agentId: 'opencode', isAvailable: false },
  ],
  adapters: [codexDescriptor],
  backups: [],
  backupsPruned: 0,
  recoveries: [],
  lastScanOutcome: { kind: 'ok', generation: 1 },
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
  })

  afterEach(() => {
    vi.unstubAllGlobals()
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
    const report = vi.fn<(record: DiagnosticRecord) => void>()
    vi.stubGlobal('harnspace', { diagnostics: { report } })
    store.ingest(stateAt(1))

    expect(store.ingest({ revision: 2, appVersion: '1.2.3' })).toBe(false)
    expect(store.state).toEqual(stateAt(1))
    expect(report).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'contract-violation',
        channel: 'app:state-changed',
        issues: expect.arrayContaining([expect.objectContaining({ path: 'settings' })]),
      }),
    )
  })

  it('reports an empty agent selection before and after the first push', () => {
    const store = useAppStateStore()

    expect(store.hasNoSelectedAgents).toBe(true)

    store.ingest(stateAt(1))
    expect(store.hasNoSelectedAgents).toBe(false)

    const empty = stateAt(2)
    store.ingest({ ...empty, settings: { ...empty.settings, agentSelection: [] } })
    expect(store.hasNoSelectedAgents).toBe(true)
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
      rows: [expect.objectContaining({ name: 'deploy', status: 'drifted', agentName: 'Codex' })],
    })
  })

  it('keeps counts, availability and the Agents rows while a newer scan is running', () => {
    const store = useAppStateStore()
    const state = { ...stateAt(1), adapters: [codexDescriptor] }

    store.ingest(state)
    store.ingestProgress({
      generation: 2,
      agentId: 'codex',
      sourceId: 'skills-native',
      index: 1,
      total: 3,
    })

    expect(store.isScanning).toBe(true)
    expect(store.counts).toEqual({ skill: 2, plugin: 0, mcp: 1 })
    expect(store.agents.summary).toEqual({ kind: 'some', total: 1, selected: 1, available: 1 })
    expect(store.agents.agents[0]).toMatchObject({
      agentId: 'codex',
      isAvailable: true,
      counts: { skill: 2, plugin: 0, mcp: 1 },
    })
  })

  it('subscribes once, reads the boot state, then follows pushes', async () => {
    const store = useAppStateStore()
    const listeners: ((state: AppState) => void)[] = []
    const report = vi.fn<(record: DiagnosticRecord) => void>()
    let stateReads = 0

    vi.stubGlobal('harnspace', {
      app: {
        state: async () => {
          stateReads += 1
          return { ok: true, data: stateAt(1) }
        },
      },
      settings: { set: async () => ({ ok: true, data: null }) },
      diagnostics: { report },
      onStateChanged: (listener: (state: AppState) => void) => {
        listeners.push(listener)
        return () => {}
      },
      onScanProgress: () => () => {},
      onWriteProgress: () => () => {},
    })

    await store.start()
    await store.start()
    expect(store.state?.revision).toBe(1)
    listeners[0]?.(stateAt(2))

    expect(stateReads).toBe(1)
    expect(listeners).toHaveLength(1)
    expect(store.state?.revision).toBe(2)
    expect(report).not.toHaveBeenCalled()
  })

  it('refuses a malformed boot reply, reports it, and leaves the store empty', async () => {
    const store = useAppStateStore()
    const report = vi.fn<(record: DiagnosticRecord) => void>()

    vi.stubGlobal('harnspace', {
      app: { state: async () => ({ ok: true, data: { revision: 2, appVersion: '1.2.3' } }) },
      settings: { set: async () => ({ ok: true, data: null }) },
      diagnostics: { report },
      onStateChanged: () => () => {},
      onScanProgress: () => () => {},
      onWriteProgress: () => () => {},
    })

    await store.start()

    expect(store.state).toBeNull()
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'contract-violation',
        channel: 'app:state',
        issues: expect.arrayContaining([expect.objectContaining({ path: 'settings' })]),
      }),
    )
  })
})

describe('the renderer store’s write progress', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const progress = (overrides: Record<string, unknown> = {}) => ({
    planId: 'plan_1',
    operation: 'install',
    state: 'planned',
    ...overrides,
  })

  it('holds the latest journal state for the sheet that owns its plan id', () => {
    const store = useAppStateStore()
    store.ingest(stateAt(1))

    expect(store.ingestWriteProgress(progress())).toBe(true)
    expect(store.ingestWriteProgress(progress({ state: 'swapped' }))).toBe(true)
    expect(store.writeProgress).toMatchObject({ planId: 'plan_1', state: 'swapped' })

    // The push closes the sheet; the value stays for the `currentStep` that
    // renders just before it disappears.
    expect(store.ingest(stateAt(2))).toBe(true)
    expect(store.writeProgress).toMatchObject({ planId: 'plan_1', state: 'swapped' })
  })

  it('refuses a malformed event and reports it', () => {
    const store = useAppStateStore()
    const report = vi.fn<(record: DiagnosticRecord) => void>()
    vi.stubGlobal('harnspace', { diagnostics: { report } })

    expect(store.ingestWriteProgress({ planId: 'plan_1', operation: 'install', state: 'halfway' })).toBe(false)
    expect(store.writeProgress).toBeNull()
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'contract-violation',
        channel: 'writes:progress',
        issues: expect.arrayContaining([expect.objectContaining({ path: 'state' })]),
      }),
    )
  })
})

describe('the renderer store’s scan progress', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const progress = (overrides: Record<string, unknown> = {}) => ({
    generation: 2,
    agentId: 'codex',
    sourceId: 'skills-native',
    index: 1,
    total: 3,
    ...overrides,
  })

  it('holds advisory progress and drops an event no newer than the stored scan', () => {
    const store = useAppStateStore()
    store.ingest(stateAt(1))

    expect(store.ingestProgress(progress())).toBe(true)
    expect(store.scanProgress).toMatchObject({ generation: 2, sourceId: 'skills-native' })
    expect(store.isScanning).toBe(true)

    // Older than what it already shows.
    expect(store.ingestProgress(progress({ generation: 2, index: 2 }))).toBe(true)
    expect(store.scanProgress).toMatchObject({ index: 2 })

    // At or below the scan the state already carries: not a newer pass.
    expect(store.ingestProgress(progress({ generation: 1, index: 1 }))).toBe(false)
    expect(store.scanProgress).toMatchObject({ generation: 2, index: 2 })
  })

  it('ends the display on an applied state push, and not on one it refused', () => {
    const store = useAppStateStore()
    store.ingest(stateAt(2))
    store.ingestProgress(progress({ generation: 3 }))

    expect(store.ingest(stateAt(2))).toBe(false)
    expect(store.isScanning).toBe(true)

    expect(store.ingest(stateAt(3))).toBe(true)
    expect(store.scanProgress).toBeNull()
    expect(store.isScanning).toBe(false)
  })

  it('refuses malformed progress and reports it', () => {
    const store = useAppStateStore()
    const report = vi.fn<(record: DiagnosticRecord) => void>()
    vi.stubGlobal('harnspace', { diagnostics: { report } })

    expect(store.ingestProgress({ generation: 2, agentId: 'codex' })).toBe(false)
    expect(store.scanProgress).toBeNull()
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'contract-violation',
        channel: 'scan:progress',
        issues: expect.arrayContaining([expect.objectContaining({ path: 'sourceId' })]),
      }),
    )
  })

  it('clears the display when the cancel resolves, because no further event will', async () => {
    const store = useAppStateStore()
    store.ingest(stateAt(1))
    store.ingestProgress(progress())

    vi.stubGlobal('harnspace', {
      scan: { cancel: async () => ({ ok: true, data: null }) },
      onScanProgress: () => () => {},
      onWriteProgress: () => () => {},
    })

    await expect(store.cancelScan()).resolves.toEqual({ ok: true, data: null })
    expect(store.scanProgress).toBeNull()
  })

  it('passes a conflict from startScan through unchanged', async () => {
    const store = useAppStateStore()

    vi.stubGlobal('harnspace', {
      scan: { start: async () => ({ ok: false, error: { code: 'conflict' } }) },
      onScanProgress: () => () => {},
      onWriteProgress: () => () => {},
    })

    await expect(store.startScan()).resolves.toEqual({ ok: false, error: { code: 'conflict' } })
  })
})
