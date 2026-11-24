import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

/**
 * The contrast claim, made executable.
 *
 * The guide at the design system's source measured contrast from the live
 * stylesheet, in a browser. That cannot run in `pnpm check`, and it cannot fail
 * a change to a hex value that no screen happens to render. This test reads the
 * same 21 token pairs out of `src/tokens/tokens.json` in Node and measures them
 * with WCAG 2.2's algorithm, so a darkening of one pair fails the build.
 *
 * Floors are the system's own, stricter than AA: every text pair is AAA (7:1)
 * and every meaningful non-text pair clears 3:1. Separators are decorative and
 * have no floor — they are counted as exempt, never as passing.
 */

type Theme = 'light' | 'dark'
type PairKind = 'text' | 'non-text' | 'decorative'

interface Pair {
  readonly label: string
  readonly fg: string
  readonly bg: string
  readonly kind: PairKind
  readonly note?: string
}

interface Rgb {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

interface MeasuredPair extends Pair {
  readonly ratio: number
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

/** One pair per text-on-surface relationship the system actually renders. */
const PAIRS: readonly Pair[] = [
  { label: 'ink on surface', fg: 'text', bg: 'surface', kind: 'text' },
  { label: 'ink on canvas', fg: 'text', bg: 'canvas', kind: 'text' },
  { label: 'muted on surface', fg: 'text-muted', bg: 'surface', kind: 'text' },
  { label: 'muted on canvas', fg: 'text-muted', bg: 'canvas', kind: 'text' },
  { label: 'subtle on surface', fg: 'text-subtle', bg: 'surface', kind: 'text' },
  { label: 'subtle on canvas', fg: 'text-subtle', bg: 'canvas', kind: 'text' },
  { label: 'accent-strong on surface', fg: 'accent-strong', bg: 'surface', kind: 'text' },
  { label: 'accent-strong on accent-tint', fg: 'accent-strong', bg: 'accent-tint', kind: 'text' },
  { label: 'on-accent on accent', fg: 'on-accent', bg: 'accent', kind: 'text' },
  { label: 'on-accent on accent-hover', fg: 'on-accent', bg: 'accent-hover', kind: 'text' },
  { label: 'on-accent on accent-press', fg: 'on-accent', bg: 'accent-press', kind: 'text' },
  { label: 'status-ok on its tint', fg: 'status-ok', bg: 'status-ok-tint', kind: 'text' },
  { label: 'drifted on surface', fg: 'status-drifted', bg: 'surface', kind: 'text' },
  { label: 'broken on surface', fg: 'status-broken', bg: 'surface', kind: 'text' },
  { label: 'broken on its tint', fg: 'status-broken', bg: 'status-broken-tint', kind: 'text' },
  {
    label: 'accent fill on surface',
    fg: 'accent',
    bg: 'surface',
    kind: 'non-text',
    note: 'border, dot, focus ring base',
  },
  {
    label: 'accent fill on canvas',
    fg: 'accent',
    bg: 'canvas',
    kind: 'non-text',
    note: 'border, dot, focus ring base',
  },
  { label: 'control border on surface', fg: 'border-control', bg: 'surface', kind: 'non-text' },
  { label: 'control border on canvas', fg: 'border-control', bg: 'canvas', kind: 'non-text' },
  {
    label: 'border on surface',
    fg: 'border',
    bg: 'surface',
    kind: 'decorative',
    note: 'separator, outside 1.4.11',
  },
  {
    label: 'border-strong on surface',
    fg: 'border-strong',
    bg: 'surface',
    kind: 'decorative',
    note: 'separator, outside 1.4.11',
  },
]

const THEMES: readonly Theme[] = ['light', 'dark']

const colourOf = (theme: Theme, role: string): string => {
  const value = tokens.color[theme][role]
  if (value === undefined) throw new Error(`${theme} has no colour token "${role}"`)
  return value
}

const parseColor = (value: string): Rgb => {
  const input = value.trim()

  const hex = /^#([\da-f]{3,8})$/i.exec(input)
  if (hex?.[1]) {
    const raw = hex[1]
    const expanded = raw.length <= 4 ? [...raw].map((part) => part + part).join('') : raw
    const channel = (start: number): number => Number.parseInt(expanded.slice(start, start + 2), 16)
    return {
      r: channel(0),
      g: channel(2),
      b: channel(4),
      a: expanded.length === 8 ? channel(6) / 255 : 1,
    }
  }

  const rgb = /^rgba?\(([^)]+)\)$/i.exec(input)
  if (rgb?.[1]) {
    const [r = 0, g = 0, b = 0, a = 1] = rgb[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number)
    return { r, g, b, a }
  }

  throw new Error(`unreadable colour: ${value}`)
}

const over = (front: Rgb, back: Rgb): Rgb => {
  const alpha = front.a + back.a * (1 - front.a)
  if (alpha === 0) return { r: 0, g: 0, b: 0, a: 0 }
  const mix = (f: number, b: number): number => (f * front.a + b * back.a * (1 - front.a)) / alpha
  return { r: mix(front.r, back.r), g: mix(front.g, back.g), b: mix(front.b, back.b), a: alpha }
}

const channel = (value: number): number => {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const luminance = ({ r, g, b }: Rgb): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)

const contrastRatio = (fg: Rgb, bg: Rgb): number => {
  const back = bg.a < 1 ? over(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg
  const front = over(fg, back)
  const first = luminance(front)
  const second = luminance(back)
  return first > second ? (first + 0.05) / (second + 0.05) : (second + 0.05) / (first + 0.05)
}

const measure = (theme: Theme): MeasuredPair[] =>
  PAIRS.map((pair) => ({
    ...pair,
    ratio: contrastRatio(parseColor(colourOf(theme, pair.fg)), parseColor(colourOf(theme, pair.bg))),
    floor: FLOORS[pair.kind],
  }))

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
  it('is the 21 relationships the system renders: 15 text, 4 non-text, 2 decorative', () => {
    expect(PAIRS).toHaveLength(21)
    expect(PAIRS.filter((pair) => pair.kind === 'text')).toHaveLength(15)
    expect(PAIRS.filter((pair) => pair.kind === 'non-text')).toHaveLength(4)
    expect(PAIRS.filter((pair) => pair.kind === 'decorative')).toHaveLength(2)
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
        expect(summary.measured).toBe(19)
        expect(summary.passed).toBe(summary.measured)

        for (const pair of results.filter((result) => result.kind === 'decorative')) {
          expect(pair.floor).toBeNull()
        }
      })
    })
  }
})
