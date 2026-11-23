import type { Database } from 'better-sqlite3'
import { expect, vi } from 'vitest'

import type { AgentId } from '../../src/shared/agents'
import type { AppState } from '../../src/shared/ipc/state'
import type { PreviewOutcome } from '../../src/shared/write'
import { createCompositionFixture, TRUSTED_SENDER, type CompositionFixture } from './composition'
import type { FixtureHome } from './fixture-home'

/**
 * The bridge a test drives: the real composition over a fixture home, with
 * every pushed state collected. Shared by the write and backup integration
 * suites so each test states its scenario rather than rebuilding the wiring.
 */
export interface BridgeHarness {
  readonly db: Database
  readonly invoke: ReturnType<CompositionFixture['open']>['invoke']
  readonly pushes: AppState[]
}

export interface BridgeHarnessOptions {
  readonly prefix: string
  readonly home: FixtureHome
  readonly pickDirectory?: () => Promise<string | null>
  readonly now?: () => Date
}

export const createBridgeHarness = (
  options: BridgeHarnessOptions,
): {
  readonly composition: CompositionFixture
  readonly harness: BridgeHarness
} => {
  const composition = createCompositionFixture(options.prefix, {
    home: options.home,
    ...(options.pickDirectory === undefined ? {} : { pickDirectory: options.pickDirectory }),
    ...(options.now === undefined ? {} : { now: options.now }),
  })
  const pushes: AppState[] = []
  const { db, invoke } = composition.open((state) => pushes.push(state))
  return { composition, harness: { db, invoke, pushes } }
}

type PlannedOutcome = Extract<PreviewOutcome, { readonly kind: 'planned' }>

export const plannedOf = (outcome: PreviewOutcome): PlannedOutcome => {
  if (outcome.kind !== 'planned') throw new Error('the preview was expected to hold a plan')
  return outcome
}

export const installThroughBridge = async (harness: BridgeHarness, agentId: AgentId): Promise<void> => {
  const reply = await harness.invoke('writes:previewInstall', { agentId }, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`install preview refused: ${reply.error.code}`)
  const planned = plannedOf(reply.data)
  const executed = await harness.invoke('writes:execute', { planId: planned.planId }, TRUSTED_SENDER)
  if (!executed.ok || executed.data.status !== 'committed') throw new Error('the install did not commit')
}

export const removeThroughBridge = async (
  harness: BridgeHarness,
  ref: { readonly agentId: AgentId; readonly sourceId: string; readonly resourceName: string },
): Promise<void> => {
  const reply = await harness.invoke('writes:previewRemove', ref, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`remove preview refused: ${reply.error.code}`)
  const planned = plannedOf(reply.data)
  const executed = await harness.invoke('writes:execute', { planId: planned.planId }, TRUSTED_SENDER)
  if (!executed.ok || executed.data.status !== 'committed') throw new Error('the remove did not commit')
}

export const stateOf = async (harness: BridgeHarness): Promise<AppState> => {
  const reply = await harness.invoke('app:state', undefined, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`app:state refused: ${reply.error.code}`)
  return reply.data
}

/** A pass settles asynchronously; the push with the newer generation is the result. */
export const rescan = async (harness: BridgeHarness): Promise<AppState> => {
  const generation = harness.pushes.at(-1)?.scan?.generation ?? 0
  const reply = await harness.invoke('scan:start', undefined, TRUSTED_SENDER)
  if (!reply.ok) throw new Error(`scan:start refused: ${reply.error.code}`)
  await vi.waitFor(() => {
    expect(harness.pushes.at(-1)?.scan?.generation ?? 0).toBeGreaterThan(generation)
  })
  const state = harness.pushes.at(-1)
  if (state === undefined) throw new Error('the scan pushed no state')
  return state
}
