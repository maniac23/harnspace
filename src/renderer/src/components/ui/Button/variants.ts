import { cva, type VariantProps } from 'class-variance-authority'

/**
 * From `shadcn-vue add button`, patched per `docs/design/components.md`:
 * the variants live here rather than in a barrel, the palette and the control
 * sizes are tokens, and the `dark:` overrides are gone because the tokens
 * already carry both themes.
 *
 * The registry's contribution that survives is its behaviour: `data-slot`,
 * `data-variant` and `data-size` for styling hooks, the `[&_svg]` sizing rules,
 * `aria-invalid` handling and the disabled/transition defaults.
 */
export const buttonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md',
    'text-base-medium font-medium select-none',
    'transition-colors duration-(--ah-motion-fast) ease-enter',
    'disabled:pointer-events-none disabled:opacity-50',
    'aria-invalid:border-status-broken',
    '[&_svg]:pointer-events-none [&_svg:not([class*=size-])]:size-4 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default: 'bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-press',
        outline: 'border border-border-control bg-surface text-text hover:bg-accent-tint',
        secondary: 'border border-border bg-surface-raised text-text hover:bg-accent-tint',
        ghost: 'text-text-muted hover:bg-accent-tint hover:text-text',
        destructive: 'bg-status-broken text-on-accent hover:bg-status-broken/90',
      },
      size: {
        sm: 'h-(--ah-size-control-sm) px-(--ah-space-4)',
        md: 'h-(--ah-size-control-md) px-(--ah-space-5)',
        lg: 'h-(--ah-size-control-lg) px-(--ah-space-6)',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
)

export type ButtonVariants = VariantProps<typeof buttonVariants>
