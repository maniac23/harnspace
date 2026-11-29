// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import type { Theme } from '../../src/shared/ipc/state'
import ThemeToggle from '../../src/renderer/src/components/ui/ThemeToggle/ThemeToggle.vue'
import { THEME_OPTIONS } from '../../src/renderer/src/derive/theme'

const mountToggle = (modelValue: Theme = 'system') =>
  mount(ThemeToggle, {
    props: {
      modelValue,
      options: THEME_OPTIONS,
      'aria-label': 'Theme',
    },
  })

describe('ThemeToggle', () => {
  it('renders three icon buttons from the theme options without a select', () => {
    const wrapper = mountToggle()
    const buttons = wrapper.findAll('button[role="radio"]')

    expect(wrapper.find('select').exists()).toBe(false)
    expect(buttons).toHaveLength(THEME_OPTIONS.length)
    expect(buttons.map((button) => button.attributes('aria-label'))).toEqual(
      THEME_OPTIONS.map((option) => option.label),
    )
    expect(buttons.map((button) => button.attributes('title'))).toEqual(
      THEME_OPTIONS.map((option) => option.description),
    )
    expect(wrapper.get('[role="radiogroup"]').attributes('aria-label')).toBe('Theme')
  })

  it('marks only the saved theme active', () => {
    const wrapper = mountToggle('dark')
    const buttons = wrapper.findAll('button[role="radio"]')

    expect(buttons.map((button) => button.attributes('aria-checked'))).toEqual(['false', 'true', 'false'])
    expect(wrapper.get('button[aria-label="Dark"]').classes()).toContain('text-on-accent')
  })

  it('emits the chosen value and nothing else without changing itself', async () => {
    const wrapper = mountToggle('system')

    await wrapper.get('button[aria-label="Dark"]').trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([['dark']])
    expect(Object.keys(wrapper.emitted())).toEqual(['update:modelValue'])
    expect(wrapper.get('button[aria-label="System"]').attributes('aria-checked')).toBe('true')
    expect(wrapper.get('button[aria-label="Dark"]').attributes('aria-checked')).toBe('false')
  })

  it('supports keyboard selection and moves focus to the next option', async () => {
    const wrapper = mount(ThemeToggle, {
      attachTo: document.body,
      props: { modelValue: 'system', options: THEME_OPTIONS, 'aria-label': 'Theme' },
    })

    await wrapper.get('button[aria-label="System"]').trigger('keydown', { key: 'ArrowRight' })

    expect(wrapper.emitted('update:modelValue')).toEqual([['light']])
    expect(document.activeElement).toBe(wrapper.get('button[aria-label="Light"]').element)
    wrapper.unmount()
  })
})
