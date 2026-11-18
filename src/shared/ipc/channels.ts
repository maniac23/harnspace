import { z } from 'zod'

import { IPC_CHANNELS } from './names'
import { AppStateSchema, SettingsPatchSchema } from './state'

/**
 * One schema pair per channel. Main parses the request strictly; the renderer
 * parses the response. There is no development-only branch.
 */
export const channelContracts = {
  [IPC_CHANNELS.appState]: {
    request: z.undefined(),
    success: AppStateSchema,
  },
  [IPC_CHANNELS.settingsSet]: {
    request: SettingsPatchSchema,
    success: z.null(),
  },
} as const

export type Channel = keyof typeof channelContracts

export type RequestOf<C extends Channel> = z.infer<(typeof channelContracts)[C]['request']>
export type SuccessOf<C extends Channel> = z.infer<(typeof channelContracts)[C]['success']>
