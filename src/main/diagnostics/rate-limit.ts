import type { DiagnosticKind } from '../../shared/diagnostics'

/**
 * `docs/architecture/ipc.md`'s rate limiter: a fixed budget per record kind per
 * window, so a CSP or rejection storm cannot fill the file. Suppressed reports
 * are counted, not written; the count reaches one `diagnostic-suppressed` line
 * when that kind next accepts a report.
 *
 * No timer: a window starts at the first report of a kind and rolls over the
 * next time that kind is seen. The clock is injected so a test can cross a
 * boundary without waiting.
 */

const WINDOW_MS = 10_000
const WINDOW_BUDGET = 100

export interface Admission {
  readonly accepted: boolean
  /** Reports dropped in the window that just closed; written once, on rollover. */
  readonly suppressedInPreviousWindow: number
}

export interface DiagnosticLimiter {
  admit(kind: DiagnosticKind): Admission
}

interface WindowState {
  startedAt: number
  accepted: number
  suppressed: number
}

export interface DiagnosticLimiterOptions {
  readonly now?: () => number
  readonly windowMs?: number
  readonly budget?: number
}

export const createDiagnosticLimiter = (options: DiagnosticLimiterOptions = {}): DiagnosticLimiter => {
  const now = options.now ?? Date.now
  const windowMs = options.windowMs ?? WINDOW_MS
  const budget = options.budget ?? WINDOW_BUDGET
  const windows = new Map<DiagnosticKind, WindowState>()

  return {
    admit: (kind) => {
      const at = now()
      const window = windows.get(kind)

      if (window === undefined || at - window.startedAt >= windowMs) {
        const suppressedInPreviousWindow = window?.suppressed ?? 0
        windows.set(kind, { startedAt: at, accepted: 1, suppressed: 0 })
        return { accepted: true, suppressedInPreviousWindow }
      }

      if (window.accepted < budget) {
        window.accepted += 1
        return { accepted: true, suppressedInPreviousWindow: 0 }
      }

      window.suppressed += 1
      return { accepted: false, suppressedInPreviousWindow: 0 }
    },
  }
}
