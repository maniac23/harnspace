import { cva, type VariantProps } from 'class-variance-authority'

/**
 * The design system's Button, kept on this repo's prop vocabulary.
 *
 * `default` is the sage primary, `outline` and `secondary` are the two
 * hairline variants the views already ask for, and `destructive` stays an
 * outlined rust rather than a filled one. The sizes are this repo's three:
 * 20 / 24 / 28, one step below the standalone's four. A control is never
 * smallest control, and the one spacing-exception control (`docs/design/DESIGN.md`).
 *
 * Behaviour comes from the registry: `data-slot`, `data-variant`, `data-size`,
 * `[&_svg]` sizing, `aria-invalid` and the disabled defaults.
 */
export const buttonVariants = cva(
  [
    'ds-interactive inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-pill',
    'font-medium',
    'disabled:pointer-events-none',
    'aria-invalid:border-status-broken',
    '[&_svg]:pointer-events-none [&_svg:not([class*=size-])]:size-4 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-press disabled:bg-accent-tint disabled:text-ink-muted',
        outline:
          'border border-input bg-transparent text-ink hover:bg-accent-tint active:bg-accent-tint disabled:text-ink-subtle',
        secondary:
          'border border-border bg-surface-raised text-ink hover:bg-accent-tint active:bg-accent-tint disabled:text-ink-subtle',
        ghost: 'bg-transparent text-ink hover:bg-accent-tint active:bg-accent-tint disabled:text-ink-subtle',
        destructive:
          'border border-status-broken/45 bg-transparent text-status-broken hover:bg-status-broken-tint active:bg-status-broken-tint disabled:text-ink-subtle',
      },
      size: {
        sm: 'h-control-sm px-2 text-caption',
        md: 'h-control-md px-3 text-small',
        lg: 'h-control-lg px-3.5 text-base',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
)

export type ButtonVariants = VariantProps<typeof buttonVariants>
