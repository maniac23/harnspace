/**
 * The one reply shape every bridge call resolves. Nothing rejects: Electron
 * serialises a thrown IPC error down to its message and drops the code, so a
 * rejection cannot carry the closed union below (`docs/architecture/ipc.md`).
 */
export type IpcErrorCode =
  | 'untrusted-sender'
  | 'invalid-request'
  | 'not-permitted'
  | 'not-found'
  | 'conflict'
  | 'plan-stale'
  | 'contract-violation'
  | 'internal'

export interface IpcError {
  readonly code: IpcErrorCode
  /** A log detail. The renderer never renders it. */
  readonly message?: string
}

export type Result<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: IpcError }
