import { writeFileSync } from 'node:fs'

import type { FreezeState } from './journal'

/**
 * The kill harness's one door into a write. `AGENT_HUB_ABORT_AT` names a journal
 * state; reaching it writes a marker and sends `SIGSTOP` to the process so the
 * test can kill it with `SIGKILL` at a point it chose, rather than racing a
 * sleep. Nothing in a shipped launch sets either variable.
 */

export const ABORT_AT_ENV = 'AGENT_HUB_ABORT_AT'
export const ABORT_MARKER_ENV = 'AGENT_HUB_ABORT_MARKER'

export interface WriteAbortHook {
  freezeAt(state: FreezeState, journalId: string): void
}

const STOP_SIGNAL = 'SIGSTOP'

export const createEnvAbortHook = (env: NodeJS.ProcessEnv = process.env): WriteAbortHook => ({
  freezeAt: (state, journalId) => {
    if (env[ABORT_AT_ENV] !== state) return

    const marker = env[ABORT_MARKER_ENV]
    if (marker !== undefined && marker.length > 0) {
      writeFileSync(marker, JSON.stringify({ state, journalId, pid: process.pid }))
    }
    process.kill(process.pid, STOP_SIGNAL)
  },
})
