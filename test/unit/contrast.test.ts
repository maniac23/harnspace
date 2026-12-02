import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { contrastPairs, measurePairs, type PairKind, type PairResult } from '../../src/tokens/contrast'

/**
 * The contrast claim, made executable.
 *
 * `src/tokens/contrast.ts` holds the 30 pairs and WCAG 2.2's algorithm; the
 * guide at `docs/design/guide/` measures the same pairs from the computed
 * stylesheet. This test measures them from `src/tokens/tokens.json` in Node, so
 * a darkening of one pair fails the build even though no screen was opened.
 *
 * Floors are the system's own, stricter than AA: every text pair is AAA (7:1)
 * and every meaningful non-text pair clears 3:1. Separators are decorative and
 * have no floor — they are counted as exempt, never as passing.
 */

type Theme = 'light' | 'dark'

interface MeasuredPair extends PairResult {
  /** The floor this pair must clear, or null where the criterion does not apply. */
  readonly floor: number | null
}

interface Summary {
  /** Pairs a criterion applies to. */
  readonly measured: number
  /** Pairs the criterion exempts. Never included in `measured` or `passed`. */
  readonly exempt: number
  readonly passed: number
  readonly failures: readonly string[]
}

const TEXT_FLOOR = 7
const NON_TEXT_FLOOR = 3

const FLOORS: Record<PairKind, number | null> = {
  text: TEXT_FLOOR,
  'non-text': NON_TEXT_FLOOR,
  decorative: null,
}

const TOKEN_FILE = new URL('../../src/tokens/tokens.json', import.meta.url)

const tokens = JSON.parse(readFileSync(TOKEN_FILE, 'utf8')) as {
  color: Record<Theme, Record<string, string>>
}

const THEMES: readonly Theme[] = ['light', 'dark']

const measure = (theme: Theme): MeasuredPair[] =>
  measurePairs((role) => tokens.color[theme][role]).map((pair) => ({ ...pair, floor: FLOORS[pair.kind] }))

/**
 * Counts the way the guide's audit does: a pair outside the criterion is
 * exempt, and an exempt pair is never in `measured` or `passed`.
 */
const summarise = (results: readonly MeasuredPair[]): Summary => {
  const applicable = results.filter((pair) => pair.floor !== null)
  const failures = applicable
    .filter((pair) => pair.ratio < (pair.floor ?? 0))
    .map((pair) => `${pair.label}: ${pair.ratio.toFixed(2)}:1, floor ${String(pair.floor)}:1`)
  return {
    measured: applicable.length,
    exempt: results.length - applicable.length,
    passed: applicable.length - failures.length,
    failures,
  }
}

describe('the token pairs in src/tokens/tokens.json', () => {
  it('is the 30 relationships the system renders: 17 text, 11 non-text, 2 decorative', () => {
    expect(contrastPairs).toHaveLength(30)
    expect(contrastPairs.filter((pair) => pair.kind === 'text')).toHaveLength(17)
    expect(contrastPairs.filter((pair) => pair.kind === 'non-text')).toHaveLength(11)
    expect(contrastPairs.filter((pair) => pair.kind === 'decorative')).toHaveLength(2)
  })

  it('defines the same colour roles in both themes', () => {
    const roles = (theme: Theme): string[] => Object.keys(tokens.color[theme]).sort()
    expect(roles('dark')).toEqual(roles('light'))
  })

  for (const theme of THEMES) {
    describe(theme, () => {
      const results = measure(theme)

      it('clears 7:1 on every text pair', () => {
        const short = results
          .filter((pair) => pair.kind === 'text' && pair.ratio < TEXT_FLOOR)
          .map((pair) => `${pair.label}: ${pair.ratio.toFixed(2)}:1`)
        expect(short).toEqual([])
      })

      it('clears 3:1 on every non-text pair', () => {
        const short = results
          .filter((pair) => pair.kind === 'non-text' && pair.ratio < NON_TEXT_FLOOR)
          .map((pair) => `${pair.label}: ${pair.ratio.toFixed(2)}:1`)
        expect(short).toEqual([])
      })

      it('counts the decorative separators as exempt, never as passing', () => {
        const summary = summarise(results)
        expect(summary.failures).toEqual([])
        expect(summary.exempt).toBe(2)
        expect(summary.measured).toBe(28)
        expect(summary.passed).toBe(summary.measured)

        for (const pair of results.filter((result) => result.kind === 'decorative')) {
          expect(pair.floor).toBeNull()
        }
      })
    })
  }
})
