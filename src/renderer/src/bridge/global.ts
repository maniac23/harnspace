import type { Bridge } from '../../../shared/ipc/bridge'

/**
 * The preload's one global. It is absent only in a test or a wiring fault, so
 * every renderer caller asks the same question the same way.
 */
export const bridgeOf = (): Bridge | undefined => (globalThis as { harnspace?: Bridge }).harnspace
