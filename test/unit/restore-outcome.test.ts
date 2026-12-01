import { describe, expect, it } from 'vitest'

import { restoreOutcome, type RestoreOutcome } from '../../src/shared/write'

/**
 * The committed restore's outcome is a function of the plan's own facts:
 * phase, whether the target existed, and whether the manifest carries the
 * managed record. The table is total rather than illustrative. An `after`
 * backup without a record is rejected during verification, so the executor
 * never sees that row; the selector still defines it for the preview schema.
 */

describe('restoreOutcome', () => {
  const cases: readonly {
    readonly phase: 'before' | 'after'
    readonly isTargetPresent: boolean
    readonly hasRecord: boolean
    readonly expected: RestoreOutcome
  }[] = [
    { phase: 'before', isTargetPresent: false, hasRecord: false, expected: 'removed' },
    { phase: 'before', isTargetPresent: false, hasRecord: true, expected: 'removed' },
    { phase: 'before', isTargetPresent: true, hasRecord: false, expected: 'detected' },
    { phase: 'before', isTargetPresent: true, hasRecord: true, expected: 'managed' },
    { phase: 'after', isTargetPresent: false, hasRecord: false, expected: 'detected' },
    { phase: 'after', isTargetPresent: false, hasRecord: true, expected: 'managed' },
    { phase: 'after', isTargetPresent: true, hasRecord: false, expected: 'detected' },
    { phase: 'after', isTargetPresent: true, hasRecord: true, expected: 'managed' },
  ]

  for (const { phase, isTargetPresent, hasRecord, expected } of cases) {
    it(`is ${expected} for ${phase}, target ${isTargetPresent ? 'present' : 'absent'}, ${hasRecord ? 'with' : 'without'} a record`, () => {
      expect(restoreOutcome(phase, isTargetPresent, hasRecord)).toBe(expected)
    })
  }
})
