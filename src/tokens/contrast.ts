/**
 * The design system's contrast claim, in one place and with no DOM.
 *
 * Two consumers read this file: `test/unit/contrast.test.ts`, which measures
 * `src/tokens/tokens.json` in Node so a value that fails a floor fails
 * `pnpm check`, and the guide at `docs/design/guide/`, which measures the same
 * pairs from the computed stylesheet so a reader can see them. One pair list,
 * one algorithm — the guide cannot drift from the build.
 *
 * Floors follow WCAG 2.2. Text pairs target AAA (7:1), meaningful non-text
 * pairs AA (3:1), and separators are decorative: counted as exempt, never as
 * passing.
 */

export interface Rgb {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

export type PairKind = 'text' | 'non-text' | 'decorative'

export interface PairDef {
  readonly label: string
  readonly fg: string
  readonly bg: string
  readonly kind: PairKind
  readonly note?: string
}

export interface PairResult extends PairDef {
  readonly ratio: number
  /** null where the criterion does not apply to this pair. */
  readonly aa: boolean | null
  readonly aaa: boolean | null
}

/** WCAG 2.2 text floor the system targets. The guide's audit measures the same number. */
export const AAA_TEXT = 7

const AA_TEXT = 4.5
const AA_NON_TEXT = 3

export const INK_FALLBACK: Rgb = { r: 255, g: 255, b: 255, a: 1 }

export const parseColor = (value: string): Rgb | null => {
  const input = value.trim()
  if (!input) return null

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

  return null
}

export const over = (front: Rgb, back: Rgb): Rgb => {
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

export const contrastRatio = (fg: Rgb, bg: Rgb): number => {
  const back = bg.a < 1 ? over(bg, INK_FALLBACK) : bg
  const front = over(fg, back)
  const first = luminance(front)
  const second = luminance(back)
  return first > second ? (first + 0.05) / (second + 0.05) : (second + 0.05) / (first + 0.05)
}

/** One pair per text-on-surface relationship the system actually renders. */
export const contrastPairs: readonly PairDef[] = [
  { label: 'ink on surface', fg: 'text', bg: 'surface', kind: 'text' },
  { label: 'ink on canvas', fg: 'text', bg: 'canvas', kind: 'text' },
  { label: 'ink on broken tint', fg: 'text', bg: 'status-broken-tint', kind: 'text' },
  { label: 'muted on broken tint', fg: 'text-muted', bg: 'status-broken-tint', kind: 'text' },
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
  { label: 'accent fill on surface', fg: 'accent', bg: 'surface', kind: 'non-text', note: 'border, dot' },
  { label: 'accent fill on canvas', fg: 'accent', bg: 'canvas', kind: 'non-text', note: 'border, dot' },
  { label: 'control border on surface', fg: 'border-control', bg: 'surface', kind: 'non-text' },
  { label: 'control border on canvas', fg: 'border-control', bg: 'canvas', kind: 'non-text' },
  {
    label: 'focus ring on canvas',
    fg: 'accent-strong',
    bg: 'canvas',
    kind: 'non-text',
    note: 'the ring base.css draws, WCAG 1.4.11',
  },
  {
    label: 'focus ring on surface-raised',
    fg: 'accent-strong',
    bg: 'surface-raised',
    kind: 'non-text',
    note: 'the ring base.css draws, WCAG 1.4.11',
  },
  {
    label: 'focus ring on surface',
    fg: 'accent-strong',
    bg: 'surface',
    kind: 'non-text',
    note: 'the ring base.css draws, WCAG 1.4.11',
  },
  {
    label: 'focus ring on accent tint',
    fg: 'accent-strong',
    bg: 'accent-tint',
    kind: 'non-text',
    note: 'the ring base.css draws, WCAG 1.4.11',
  },
  {
    label: 'focus ring on broken tint',
    fg: 'accent-strong',
    bg: 'status-broken-tint',
    kind: 'non-text',
    note: 'the ring base.css draws, WCAG 1.4.11',
  },
  {
    label: 'focus ring on drifted tint',
    fg: 'accent-strong',
    bg: 'status-drifted-tint',
    kind: 'non-text',
    note: 'the ring base.css draws, WCAG 1.4.11',
  },
  {
    label: 'focus ring on ok tint',
    fg: 'accent-strong',
    bg: 'status-ok-tint',
    kind: 'non-text',
    note: 'the ring base.css draws, WCAG 1.4.11',
  },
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

/**
 * Measures every pair against a colour lookup, so callers supply the values
 * rather than this module reading a file or the DOM. An unreadable colour
 * measures as 0:1 and fails, which is the loud outcome a missing token wants.
 */
export const measurePairs = (read: (role: string) => string | undefined): PairResult[] =>
  contrastPairs.map((pair) => {
    const fg = parseColor(read(pair.fg) ?? '')
    const bg = parseColor(read(pair.bg) ?? '')
    if (!fg || !bg) return { ...pair, ratio: 0, aa: false, aaa: null }

    const ratio = contrastRatio(fg, bg)
    if (pair.kind === 'text') return { ...pair, ratio, aa: ratio >= AA_TEXT, aaa: ratio >= AAA_TEXT }
    if (pair.kind === 'non-text') return { ...pair, ratio, aa: ratio >= AA_NON_TEXT, aaa: null }
    return { ...pair, ratio, aa: null, aaa: null }
  })
