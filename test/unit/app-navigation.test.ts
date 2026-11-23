// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'

/**
 * The shell the design names: one navigation column, present on every section
 * route and outside the routed view so it survives a selection change
 * (`docs/architecture/renderer-host.md`, The navigation column). The column
 * itself paints no background: the window's vibrancy is behind it.
 */

const SECTIONS = [
  { section: 'dashboard', label: 'Dashboard', href: '/dashboard' },
  { section: 'skills', label: 'Skills', href: '/skills' },
  { section: 'plugins', label: 'Plugins', href: '/plugins' },
  { section: 'mcp', label: 'MCP servers', href: '/mcp' },
  { section: 'agents', label: 'Agents', href: '/agents' },
  { section: 'settings', label: 'Settings', href: '/settings' },
] as const

const mounted: VueWrapper[] = []

const mountAt = async (path: string): Promise<VueWrapper> => {
  const pinia = createPinia()
  setActivePinia(pinia)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()

  return wrapper
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

describe('the navigation column', () => {
  it('renders every section in order and marks Dashboard as current', async () => {
    const wrapper = await mountAt('/dashboard')
    const nav = wrapper.get('[data-testid="app-sidebar"]')

    expect(nav.element.tagName).toBe('NAV')
    expect(nav.attributes('aria-label')).toBe('Sections')

    const links = wrapper.findAll('[data-testid="app-sidebar-link"]')
    expect(links.map((link) => link.text())).toEqual(SECTIONS.map((item) => item.label))
    expect(links.map((link) => link.attributes('href'))).toEqual(SECTIONS.map((item) => item.href))
    expect(links.map((link) => link.attributes('data-section'))).toEqual(SECTIONS.map((item) => item.section))
    expect(nav.get('[aria-current="page"]').text()).toBe('Dashboard')
  })

  it('paints no background of its own, so the window’s vibrancy stays visible', async () => {
    const wrapper = await mountAt('/dashboard')
    const nav = wrapper.get('[data-testid="app-sidebar"]')

    expect(nav.classes().filter((name) => name.startsWith('bg-'))).toEqual([])
  })

  it.each([
    ['dashboard', '/dashboard'],
    ['dashboard', '/'],
    ['skills', '/skills'],
    ['skills', '/skills/deploy'],
    ['plugins', '/plugins'],
    ['mcp', '/mcp'],
    ['mcp', '/mcp/github'],
    ['agents', '/agents'],
    ['settings', '/settings'],
    ['settings', '/settings/general'],
    ['settings', '/settings/backups'],
    ['settings', '/settings/agents'],
    ['settings', '/settings/about'],
  ])('keeps %s current on %s', async (section, path) => {
    const wrapper = await mountAt(path)
    const current = wrapper.findAll('[data-testid="app-sidebar-link"][aria-current="page"]')

    expect(current).toHaveLength(1)
    expect(current[0]?.attributes('data-section')).toBe(section)
  })

  it.each(['/setup/1', '/no-such-route'])('stays out of %s, which is not a section', async (path) => {
    const wrapper = await mountAt(path)

    expect(wrapper.find('[data-testid="app-sidebar"]').exists()).toBe(false)
  })
})
