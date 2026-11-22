import type { WriteProgress } from '../write'
import type { DerivedGroups } from './derive'
import type { ScanProgress } from './events'
import type { AppState } from './state'

/**
 * The one object preload exposes. Groups are frozen, there is no generic
 * `invoke`, and a subscription is registered once and returns an unsubscribe.
 *
 * Every group and method is computed from the channel registry (`derive.ts`):
 * adding a channel adds a method here with no second edit. The preload builds
 * the object by walking `invokeChannels`, and `bridge-surface.test.ts` walks
 * the table in both directions to prove the object matches it;
 * `bridge-type.test.ts` keeps the derived signature honest. The derived groups
 * cover the invoke table only; a member without a schema pair — the
 * subscriptions here — is composed beside it.
 */
export type Bridge = DerivedGroups & {
  onStateChanged(listener: (state: AppState) => void): () => void
  onScanProgress(listener: (progress: ScanProgress) => void): () => void
  onWriteProgress(listener: (progress: WriteProgress) => void): () => void
}
