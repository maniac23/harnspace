import { describe, expect, it } from 'vitest'

import { createDiagnosticLimiter } from '../../src/main/diagnostics/rate-limit'

/**
 * The budget `ipc.md` states: 100 reports per kind per 10 seconds. The clock is
 * a number here, so crossing a window needs no waiting.
 */
const limiterAt = () => {
  let at = 1_000
  const limiter = createDiagnosticLimiter({ now: () => at })
  return {
    limiter,
    advance: (milliseconds: number) => {
      at += milliseconds
    },
  }
}

describe('the diagnostic rate limiter', () => {
  it('accepts the budget, drops the excess, and reports the count once it accepts again', () => {
    const { limiter, advance } = limiterAt()

    for (let index = 0; index < 100; index += 1) {
      expect(limiter.admit('renderer-error')).toEqual({ accepted: true, suppressedInPreviousWindow: 0 })
    }
    for (let index = 0; index < 50; index += 1) {
      expect(limiter.admit('renderer-error')).toEqual({ accepted: false, suppressedInPreviousWindow: 0 })
    }

    advance(10_000)
    expect(limiter.admit('renderer-error')).toEqual({ accepted: true, suppressedInPreviousWindow: 50 })
    expect(limiter.admit('renderer-error')).toEqual({ accepted: true, suppressedInPreviousWindow: 0 })
  })

  it('spends a budget per kind, so a CSP storm cannot silence a renderer error', () => {
    const { limiter } = limiterAt()

    for (let index = 0; index < 100; index += 1) limiter.admit('csp-violation')
    expect(limiter.admit('csp-violation').accepted).toBe(false)

    expect(limiter.admit('renderer-error')).toEqual({ accepted: true, suppressedInPreviousWindow: 0 })
    expect(limiter.admit('unhandled-rejection')).toEqual({ accepted: true, suppressedInPreviousWindow: 0 })
    expect(limiter.admit('contract-violation')).toEqual({ accepted: true, suppressedInPreviousWindow: 0 })
  })

  it('starts a fresh window only when the window has elapsed', () => {
    const { limiter, advance } = limiterAt()

    for (let index = 0; index < 100; index += 1) limiter.admit('renderer-error')
    advance(9_999)
    expect(limiter.admit('renderer-error').accepted).toBe(false)

    advance(1)
    expect(limiter.admit('renderer-error').accepted).toBe(true)
  })
})
