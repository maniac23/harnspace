import {
  AAA_TEXT,
  INK_FALLBACK,
  contrastRatio,
  measurePairs,
  over,
  parseColor,
  type PairResult,
  type Rgb,
} from '../../../src/tokens/contrast'

/**
 * The browser half of the contrast claim. The pair list and the algorithm are
 * `src/tokens/contrast.ts`'s — the same module `test/unit/contrast.test.ts`
 * measures — so the guide can show a verdict but never invent one. What lives
 * here is reading values out of the computed stylesheet and auditing every
 * rendered text node against its stacked background.
 *
 * The audit uses the system's floor, not WCAG's large-text allowance: every
 * step is measured as normal text (DESIGN.md, Contrast).
 */

export interface TextFailure {
  readonly label: string
  readonly ratio: number
  readonly floor: number
}

export interface AuditResult {
  readonly measured: number
  readonly exempt: number
  readonly unmeasured: number
  readonly failures: readonly TextFailure[]
}

export const token = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(`--ds-${name}`).trim()

/** The pairs, measured from the stylesheet the page is actually painted with. */
export const measureFromStylesheet = (): PairResult[] => measurePairs(token)

const effectiveBackground = (el: HTMLElement): Rgb | null => {
  let acc: Rgb | null = null
  let node: HTMLElement | null = el

  while (node) {
    const style = getComputedStyle(node)
    if (style.backgroundImage && style.backgroundImage !== 'none') return null
    const colour = parseColor(style.backgroundColor)
    if (colour && colour.a > 0) {
      acc = acc ? over(acc, colour) : colour
      if (acc.a >= 1) return acc
    }
    node = node.parentElement
  }

  return acc ?? INK_FALLBACK
}

/** Measures every rendered text node against its real stacked background. */
export const auditText = (scope: HTMLElement): AuditResult => {
  const failures: TextFailure[] = []
  let measured = 0
  let exempt = 0
  let unmeasured = 0
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? ''
    if (!text) continue

    const parent = node.parentElement
    if (!parent || parent.closest('[data-contrast-ignore]')) continue
    if (parent.closest('[disabled], [aria-disabled="true"], [data-contrast-exempt]')) {
      exempt += 1
      continue
    }

    const style = getComputedStyle(parent)
    if (style.visibility === 'hidden' || style.display === 'none') continue
    if (parent.getBoundingClientRect().width === 0) continue

    const fg = parseColor(style.color)
    if (!fg) continue

    const bg = effectiveBackground(parent)
    if (!bg) {
      unmeasured += 1
      continue
    }

    measured += 1
    const ratio = contrastRatio(fg, bg)
    if (ratio < AAA_TEXT) failures.push({ label: text.slice(0, 40), ratio, floor: AAA_TEXT })
  }

  return { measured, exempt, unmeasured, failures }
}
