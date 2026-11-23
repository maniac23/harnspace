/**
 * Channel names, and nothing else: the preload imports this module, so it must
 * stay dependency-free and free of Zod. No name crosses the bridge as data.
 *
 * `invokeChannels` lists each invoke name once, in the form it is sent, and is
 * what the preload walks. `eventChannels` is the other direction: it is keyed by
 * the wire string so the one push site names it the way it is sent.
 */
export const invokeChannels = [
  'app:state',
  'app:completeSetup',
  'app:resetIndex',
  'scan:start',
  'scan:cancel',
  'writes:previewInstall',
  'writes:previewRemove',
  'writes:previewRestore',
  'writes:execute',
  'backups:delete',
  'settings:set',
  'system:reveal',
  'mcp:copyJson',
  'diagnostics:copySnapshot',
] as const

export type InvokeChannel = (typeof invokeChannels)[number]

export const eventChannels = {
  'app:state-changed': 'app:state-changed',
  'scan:progress': 'scan:progress',
  'writes:progress': 'writes:progress',
} as const

export type EventChannel = (typeof eventChannels)[keyof typeof eventChannels]

/** Both directions, for the one consumer that names a channel without knowing its direction. */
export type IpcChannel = InvokeChannel | EventChannel
