import type { IpcErrorCode } from '../../shared/ipc/envelope'

/**
 * A well-formed request the app declines as a fact, not a bug: a stale
 * identity, a read-only capability, a scan already running. The invoker turns
 * it into its code without logging a stack, because a refusal is a control-flow
 * branch (`docs/architecture/ipc.md`). An ordinary throw still keeps the
 * `internal` path.
 *
 * The code union is extracted from the shared closed list rather than repeated,
 * so a new code has one table to edit.
 */
export type RefusalCode = Extract<IpcErrorCode, 'not-permitted' | 'not-found' | 'conflict' | 'plan-stale'>

export class IpcRefusal extends Error {
  readonly code: RefusalCode

  constructor(code: RefusalCode) {
    super(code)
    this.name = IpcRefusal.name
    this.code = code
  }
}
