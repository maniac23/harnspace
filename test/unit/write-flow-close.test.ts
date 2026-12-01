// @vitest-environment happy-dom
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'

import { useWriteFlow, type WriteSheetState } from '../../src/renderer/src/composables/useWriteFlow'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import type { AppState, LastScanOutcome } from '../../src/shared/ipc/state'
import type { InstallationStatus } from '../../src/shared/scan'
import { appState, installation, scanOf } from '../support/scan-fixtures'
import { restorePlan } from '../support/write-sheet'

/**
 * The committed sheet's close predicate: only a newer successful scan that
 * agrees with the plan closes it. A failure bump, an unchanged generation, and
 * a successful scan that reports a different status all keep it open
 * (`skills-ux.md`).
 */

const committed = (scanGeneration: number): WriteSheetState => ({
  kind: 'committed',
  request: { operation: 'restore', backupId: 'bkp_1' },
  plan: restorePlan(),
  scanGeneration,
  pruned: 0,
})

const stateWith = (
  generation: number,
  status: InstallationStatus,
  outcome: LastScanOutcome = { kind: 'ok', generation },
): AppState => {
  const scan = scanOf({
    generation,
    installations: [installation({ agentId: 'opencode', status })],
  })
  return {
    ...appState(scan),
    // A success after a failure at the same generation still needs its own push.
    revision: generation * 10 + (outcome.kind === 'failed' ? 1 : 2),
    lastScanOutcome: outcome,
  }
}

describe('a committed write sheet', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('closes on a newer successful scan that confirms the plan', async () => {
    const store = useAppStateStore()
    const flow = useWriteFlow()
    flow.sheet.value = committed(1)

    store.ingest(stateWith(2, 'managed'))
    await nextTick()

    expect(flow.sheet.value).toBeNull()
  })

  it('stays open when the follow-up scan fails', async () => {
    const store = useAppStateStore()
    const flow = useWriteFlow()
    flow.sheet.value = committed(1)

    store.ingest(stateWith(2, 'managed', { kind: 'failed', generation: 2, code: 'scan-failed' }))
    await nextTick()

    expect(flow.sheet.value?.kind).toBe('committed')
  })

  it('stays open when a successful scan does not advance the generation', async () => {
    const store = useAppStateStore()
    const flow = useWriteFlow()
    flow.sheet.value = committed(1)

    store.ingest(stateWith(1, 'managed'))
    await nextTick()

    expect(flow.sheet.value?.kind).toBe('committed')
  })

  it('stays open when the newer successful scan reports a different status', async () => {
    const store = useAppStateStore()
    const flow = useWriteFlow()
    flow.sheet.value = committed(1)

    store.ingest(stateWith(2, 'broken'))
    await nextTick()

    expect(flow.sheet.value?.kind).toBe('committed')
  })

  it('closes after a failed pass once a newer successful scan confirms the plan', async () => {
    const store = useAppStateStore()
    const flow = useWriteFlow()
    flow.sheet.value = committed(1)

    store.ingest(stateWith(2, 'managed', { kind: 'failed', generation: 2, code: 'scan-failed' }))
    await nextTick()
    expect(flow.sheet.value?.kind).toBe('committed')

    store.ingest(stateWith(2, 'managed'))
    await nextTick()
    expect(flow.sheet.value).toBeNull()
  })
})
