import type { AppState, SettingsPatch } from '../../shared/ipc/state'
import type { SettingsStore } from '../settings/store'

export interface AppStateSource {
  current(): AppState
  applySettingsPatch(patch: SettingsPatch): AppState
}

export interface AppStateSourceOptions {
  readonly settings: SettingsStore
  readonly appVersion: string
}

/**
 * `revision` is main's counter and lives here rather than in the store: every
 * mutation of the state — an import, a write, a settings change, a backup
 * deletion — bumps it, and the renderer applies a push only when it is greater.
 * It does not survive a launch, because the renderer holds nothing across one.
 */
export const createAppStateSource = (options: AppStateSourceOptions): AppStateSource => {
  let revision = 0

  const compose = (): AppState => ({
    revision,
    appVersion: options.appVersion,
    ...options.settings.read(),
    // Null until #21 imports the first scan. The renderer derives zero counts.
    scan: null,
  })

  return {
    current: compose,
    applySettingsPatch: (patch) => {
      options.settings.patch(patch)
      revision += 1
      return compose()
    },
  }
}
