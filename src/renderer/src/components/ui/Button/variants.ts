import { cva, type VariantProps } from 'class-variance-authority'

/**
 * Variants are written against the generated tokens, not Tailwind's default
 * scale, so a vendored component cannot introduce a padding, radius or colour
 * the visual language does not have.
 */
export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center whitespace-nowrap rounded-md',
    'text-base-medium font-medium select-none',
    'transition-colors duration-(--ah-motion-fast) ease-enter',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong',
    'disabled:pointer-events-none disabled:opacity-50',
  ].join(' '),
  {
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-press',
        secondary: 'border border-border bg-surface-raised text-text hover:bg-accent-tint',
        ghost: 'text-text-muted hover:bg-accent-tint hover:text-text',
      },
      size: {
        sm: 'h-(--ah-size-control-sm) px-(--ah-space-4)',
        md: 'h-(--ah-size-control-md) px-(--ah-space-5)',
        lg: 'h-(--ah-size-control-lg) px-(--ah-space-6)',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export type ButtonVariants = VariantProps<typeof buttonVariants>
