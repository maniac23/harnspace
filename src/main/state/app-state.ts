import { z } from 'zod'

import { AppStateSchema, type AppState, type SettingsPatch } from '../../shared/ipc/state'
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
 * A state main built and will not hand out. Main-local: it never crosses the
 * bridge, so it is not part of the shared contract. It carries the issue paths
 * in the format the log speaks (`invalid-request` names them the same way);
 * #64 makes the invoker's catch recognise it as `state-invalid`.
 */
export class StateCompositionError extends Error {
  readonly issues: readonly string[]

  constructor(error: z.ZodError) {
    const issues = error.issues.map((issue) => issue.path.map(String).join('.'))
    super(`the composed app state failed its schema: ${issues.join(', ')}`, { cause: error })
    this.name = StateCompositionError.name
    this.issues = issues
  }
}

/**
 * `revision` is main's counter and lives here rather than in the store: every
 * mutation of the state — an import, a write, a settings change, a backup
 * deletion — bumps it, and the renderer applies a push only when it is greater.
 * It does not survive a launch, because the renderer holds nothing across one.
 *
 * The five fields are written one at a time, so a field the settings store
 * starts returning cannot be spread in, and the result is parsed before it is
 * returned: a value the types cannot see stops here, not at the renderer.
 */
export const createAppStateSource = (options: AppStateSourceOptions): AppStateSource => {
  let revision = 0

  const compose = (): AppState => {
    const stored = options.settings.read()

    const composed: AppState = {
      revision,
      appVersion: options.appVersion,
      setupCompleted: stored.setupCompleted,
      settings: stored.settings,
      // Null until #21 imports the first scan. The renderer derives zero counts.
      scan: null,
    }

    const parsed = AppStateSchema.safeParse(composed)
    if (!parsed.success) throw new StateCompositionError(parsed.error)
    return parsed.data
  }

  return {
    current: compose,
    applySettingsPatch: (patch) => {
      options.settings.patch(patch)
      revision += 1
      return compose()
    },
  }
}
