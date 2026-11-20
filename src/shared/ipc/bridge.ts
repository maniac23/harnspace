import type { DerivedGroups } from './derive'
import type { AppState } from './state'

/**
 * The one object preload exposes. Groups are frozen, there is no generic
 * `invoke`, and a subscription is registered once and returns an unsubscribe.
 *
 * Every group and method is computed from the channel registry (`derive.ts`):
 * adding a channel adds a method here with no second edit, and the hand-written
 * object in `src/preload/bridge.ts` stops compiling if one is missing. The
 * derived groups cover the invoke table only; a member without a schema pair —
 * the subscription here — is composed beside it.
 */
export type Bridge = DerivedGroups & {
  onStateChanged(listener: (state: AppState) => void): () => void
}
