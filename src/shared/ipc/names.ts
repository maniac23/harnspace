/**
 * Channel names, and nothing else: the preload imports this module, so it must
 * stay dependency-free and free of Zod. No name crosses the bridge as data.
 */
export const IPC_CHANNELS = {
  appState: 'app:state',
  settingsSet: 'settings:set',
  stateChanged: 'app:state-changed',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]
