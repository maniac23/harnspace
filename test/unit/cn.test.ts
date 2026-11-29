import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { cn, COLOUR_ROLES, CONTROL_SIZES, TYPE_STEPS } from '../../src/renderer/src/lib/cn'

const THEME = readFileSync('src/renderer/src/styles/theme.css', 'utf8')

const declared = (pattern: RegExp): string[] => [...THEME.matchAll(pattern)].map((match) => match[1] as string)

/**
 * The engine knows only what `lib/cn.ts` registers, and `theme.css` is where a
 * token becomes a utility. A role, step or control size added to one list and
 * not the other produces classes that silently stop merging, so the two are
 * held equal here rather than trusted to stay in step.
 */
describe('cn knows this repo’s tokens', () => {
  it('registers every colour role theme.css defines', () => {
    const colours = declared(/^\s*--color-([a-z0-9-]+):/gm)

    expect(new Set(COLOUR_ROLES)).toEqual(new Set(colours))
  })

  it('registers every type step theme.css defines', () => {
    const steps = declared(/^\s*--text-([a-z0-9-]+):/gm).filter(
      (name) => !name.endsWith('--line-height') && !name.endsWith('--font-weight'),
    )

    expect(new Set(TYPE_STEPS)).toEqual(new Set(steps))
  })

  it('registers every control size theme.css defines', () => {
    const sizes = declared(/^\s*--spacing-(control-[a-z0-9-]+):/gm)

    expect(new Set(CONTROL_SIZES)).toEqual(new Set(sizes))
  })
})

describe('cn merges a token utility as what it is', () => {
  it('keeps a type step and a colour side by side', () => {
    expect(cn('text-small', 'text-ink').split(' ')).toEqual(['text-small', 'text-ink'])
  })

  it('lets a colour replace a colour without eating the type step', () => {
    expect(cn('text-small text-ink-muted', 'text-status-broken')).toBe('text-small text-status-broken')
  })

  it('lets a height replace a height', () => {
    expect(cn('h-control-md', 'h-control-lg')).toBe('h-control-lg')
  })

  it('lets a square own both axes over the height the variant set', () => {
    expect(cn('h-control-md w-auto', 'size-control-xl')).toBe('size-control-xl')
  })

  it('leaves a class it does not know alone', () => {
    expect(cn('ds-interactive', 'h-control-lg').split(' ')).toEqual(['ds-interactive', 'h-control-lg'])
  })
})
