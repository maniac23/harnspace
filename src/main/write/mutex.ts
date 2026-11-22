/**
 * One write at a time, globally (`write-path.md`, Concurrency). The mutex is
 * process state and dies with the process; the journal, not the mutex, is what
 * makes a crash safe. A second request is rejected, never queued.
 */

let activeWrite: string | null = null

export class WriteInProgressError extends Error {
  constructor() {
    super('a write is in progress')
    this.name = 'WriteInProgressError'
  }
}

export const beginWrite = (name: string): void => {
  if (activeWrite !== null) throw new WriteInProgressError()
  activeWrite = name
}

export const endWrite = (): void => {
  activeWrite = null
}
