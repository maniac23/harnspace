import { cva, type VariantProps } from 'class-variance-authority'

/**
 * `neutral` is a hairline chip, `ok` is the installation-presence pair, and
 * `skill` is the uppercase caption on the accent tint. A skill status is never
 * a Pill: Managed, Detected, Drifted and Broken are `StatusLabel`s, so status
 * is carried by a shape and a word rather than by a fill.
 */
export const pillVariants = cva('inline-flex items-center whitespace-nowrap rounded-pill font-medium', {
  variants: {
    variant: {
      neutral: 'border border-border text-ink-muted',
      ok: 'bg-status-ok-tint text-status-ok',
      skill: 'bg-accent-tint uppercase tracking-overline text-accent-strong',
    },
    size: {
      sm: 'h-5 gap-1.5 px-2 text-caption',
      md: 'h-6 gap-1.5 px-2.5 text-small',
    },
  },
  defaultVariants: { variant: 'neutral', size: 'sm' },
})

export type PillVariants = VariantProps<typeof pillVariants>
