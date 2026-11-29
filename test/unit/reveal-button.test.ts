// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import RevealButton from '../../src/renderer/src/components/RevealButton/RevealButton.vue'

/**
 * Both forms of the one reveal affordance: the default text form takes its
 * glyph size from `Button`'s own `[&_svg]` rule, and the icon-only exception
 * carries the 14px glyph plus the accessible name and tooltip that a lone
 * glyph needs.
 */
describe('RevealButton', () => {
  it('renders the text form with its label and the button-sized glyph', () => {
    const wrapper = mount(RevealButton, { props: { label: 'Reveal in Finder' } })
    const button = wrapper.get('button')
    const glyph = wrapper.get('svg')

    expect(button.text()).toBe('Reveal in Finder')
    expect(button.classes()).toContain('[&_svg:not([class*=size-])]:size-4')
    expect(glyph.classes()).toContain('lucide-folder-open')
    expect(glyph.classes().some((name) => name.startsWith('size-'))).toBe(false)
    expect(glyph.attributes('stroke-width')).toBe('1.5')
    expect(glyph.attributes('aria-hidden')).toBe('true')
    expect(button.attributes('aria-label')).toBeUndefined()
    expect(button.attributes('title')).toBeUndefined()
  })

  it('renders the icon-only form at 14px with an accessible name and tooltip', () => {
    const wrapper = mount(RevealButton, {
      props: { isIconOnly: true, accessibleName: 'Reveal build-tools in Finder' },
      attrs: { 'data-testid': 'plugin-detail-reveal' },
    })
    const button = wrapper.get('[data-testid="plugin-detail-reveal"]')
    const glyph = wrapper.get('svg')

    expect(button.text()).toBe('')
    expect(button.attributes('aria-label')).toBe('Reveal build-tools in Finder')
    expect(button.attributes('title')).toBe('Reveal build-tools in Finder')
    expect(glyph.attributes('width')).toBe('14')
    expect(glyph.attributes('height')).toBe('14')
    expect(glyph.classes()).toContain('size-3.5')
    expect(glyph.attributes('stroke-width')).toBe('1.5')
    expect(glyph.attributes('aria-hidden')).toBe('true')
  })

  it('passes the caller test id, class, click and disabled to the button', async () => {
    const onClick = vi.fn()
    const wrapper = mount(RevealButton, {
      props: { label: 'Reveal' },
      attrs: { 'data-testid': 'backup-reveal-1', class: 'self-start', onClick },
    })
    const button = wrapper.get('[data-testid="backup-reveal-1"]')

    expect(button.classes()).toContain('self-start')
    expect(button.attributes('type')).toBe('button')
    await button.trigger('click')
    expect(onClick).toHaveBeenCalledOnce()

    const disabled = mount(RevealButton, {
      props: { label: 'Reveal' },
      attrs: { disabled: true },
    })
    expect(disabled.get('button').attributes('disabled')).toBeDefined()
  })
})
