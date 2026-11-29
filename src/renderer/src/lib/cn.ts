import { createCn } from 'cn/config'

/**
 * The merge engine knows Tailwind's own scales, not this repo's. `@theme` in
 * `styles/theme.css` teaches Tailwind the token names, so the engine is taught
 * the same names here: without them `text-ink` is read as a type step and
 * swallows `text-small`, and `h-control-lg` cannot displace `h-control-md`
 * because both survive and CSS source order decides. `test/unit/cn.test.ts`
 * fails when `theme.css` gains a role, a step or a control size this file
 * does not carry.
 */
export const COLOUR_ROLES = [
  'canvas',
  'surface',
  'surface-raised',
  'border',
  'border-strong',
  'input',
  'ink',
  'ink-muted',
  'ink-subtle',
  'accent',
  'accent-hover',
  'accent-press',
  'accent-strong',
  'accent-tint',
  'on-accent',
  'status-ok',
  'status-ok-dot',
  'status-ok-tint',
  'status-broken',
  'status-broken-tint',
  'status-drifted',
  'status-drifted-tint',
  'glass-hairline',
  'scrim',
  // shadcn-vue vocabulary, mapped onto the same roles in theme.css
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'destructive',
  'ring',
] as const

export const TYPE_STEPS = [
  'display',
  'title-1',
  'title-2',
  'title-3',
  'body',
  'body-medium',
  'base',
  'base-medium',
  'small',
  'caption',
  'overline',
  'mono',
] as const

export const CONTROL_SIZES = ['control-sm', 'control-md', 'control-lg', 'control-xl'] as const

const withPrefix = (prefix: string, names: readonly string[]): string[] => names.map((name) => `${prefix}-${name}`)

/**
 * Every colour utility a call site may set, so a colour overrides a colour and
 * never collides with a type step. `size-*` owns both axes of a square, so it
 * displaces a height or a width the variant already set.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      'text-color': withPrefix('text', COLOUR_ROLES),
      'bg-color': withPrefix('bg', COLOUR_ROLES),
      'border-color': withPrefix('border', COLOUR_ROLES),
      'divide-color': withPrefix('divide', COLOUR_ROLES),
      'outline-color': withPrefix('outline', COLOUR_ROLES),
      'ring-color': withPrefix('ring', COLOUR_ROLES),
      fill: withPrefix('fill', COLOUR_ROLES),
      stroke: withPrefix('stroke', COLOUR_ROLES),
      'caret-color': withPrefix('caret', COLOUR_ROLES),
      'font-size': withPrefix('text', TYPE_STEPS),
      h: withPrefix('h', CONTROL_SIZES),
      size: withPrefix('size', CONTROL_SIZES),
    },
    conflictingClassGroups: { size: ['h', 'w'] },
  },
})
