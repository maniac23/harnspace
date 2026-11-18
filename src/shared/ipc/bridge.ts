import type { AppState, SettingsPatch } from './state'
import type { Result } from './envelope'

/**
 * The one object preload exposes. Groups are frozen, there is no generic
 * `invoke`, and a subscription is registered once and returns an unsubscribe.
 */
export interface Bridge {
  readonly app: {
    state(): Promise<Result<AppState>>
  }
  readonly settings: {
    set(patch: SettingsPatch): Promise<Result<null>>
  }
  onStateChanged(listener: (state: AppState) => void): () => void
}
