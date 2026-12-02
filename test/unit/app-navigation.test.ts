// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { SIDEBAR_RAIL_STORAGE_KEY } from '../../src/renderer/src/stores/sidebar'
import { appState } from '../support/scan-fixtures'
import { rendererBridge, stubRendererBridge } from '../support/renderer-bridge'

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

const GROUPS = [
  { label: 'Overview', sections: ['dashboard'] },
  { label: 'Inventory', sections: ['skills', 'plugins', 'mcp', 'agents'] },
  { label: 'System', sections: ['settings'] },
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

beforeEach(() => {
  globalThis.localStorage.clear()
  document.documentElement.style.removeProperty('--ds-motion-shell')
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

const pressRailShortcut = async (): Promise<void> => {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', metaKey: true, bubbles: true, cancelable: true }),
  )
  await flushPromises()
}

describe('the navigation column', () => {
  it('renders every section in its group and marks Dashboard as current', async () => {
    const wrapper = await mountAt('/dashboard')
    const sidebar = wrapper.get('[data-testid="app-sidebar"]')
    const nav = sidebar.get('nav')

    expect(sidebar.element.tagName).toBe('ASIDE')
    expect(nav.attributes('aria-label')).toBe('Sections')
    expect(sidebar.get('[aria-label="Hide sidebar"]').classes()).toContain('ds-no-drag')

    const header = wrapper.get('header')
    expect(header.classes()).toContain('ds-drag')
    expect(header.find('.ds-no-drag').exists()).toBe(true)

    const groups = wrapper.findAll('[data-testid="app-sidebar-group"]')
    expect(groups.map((group) => group.get('p').text())).toEqual(GROUPS.map((group) => group.label))
    expect(groups.map((group) => group.attributes('data-group'))).toEqual(GROUPS.map((group) => group.label))
    expect(groups.map((group) => group.findAll('[data-testid="app-sidebar-link"]').length)).toEqual(
      GROUPS.map((group) => group.sections.length),
    )

    const links = wrapper.findAll('[data-testid="app-sidebar-link"]')
    expect(links.map((link) => link.text())).toEqual(SECTIONS.map((item) => item.label))
    expect(links.map((link) => link.attributes('href'))).toEqual(SECTIONS.map((item) => item.href))
    expect(links.map((link) => link.attributes('data-section'))).toEqual(SECTIONS.map((item) => item.section))
    expect(nav.get('[aria-current="page"]').text()).toBe('Dashboard')
  })

  it('gives every row one 16px interface glyph at the icon stroke', async () => {
    const wrapper = await mountAt('/dashboard')

    for (const link of wrapper.findAll('[data-testid="app-sidebar-link"]')) {
      const icon = link.get('svg')
      expect(icon.attributes('width')).toBe('16')
      expect(icon.attributes('height')).toBe('16')
      expect(icon.attributes('stroke-width')).toBe('1.5')
      expect(icon.attributes('aria-hidden')).toBe('true')
    }
  })

  it('shows the app mark in the brand, under the wordmark that names it', async () => {
    const wrapper = await mountAt('/dashboard')
    const brand = wrapper.get('[data-testid="app-sidebar"] [data-testid="app-logo"]')

    expect(brand.attributes('aria-hidden')).toBe('true')
    expect(brand.findAll('rect')).toHaveLength(3)
    expect(wrapper.get('[data-testid="app-sidebar"]').text()).toContain('Harnspace')
  })

  it('paints no background of its own, so the window’s vibrancy stays visible', async () => {
    const wrapper = await mountAt('/dashboard')
    const sidebar = wrapper.get('[data-testid="app-sidebar"]')

    expect(sidebar.classes().filter((name) => name.startsWith('bg-'))).toEqual([])
  })

  it('collapses to the rail from the head control and restores from the page header', async () => {
    const wrapper = await mountAt('/dashboard')
    const sidebar = wrapper.get('[data-testid="app-sidebar"]')

    await wrapper.get('[aria-label="Hide sidebar"]').trigger('click')
    await flushPromises()

    expect(sidebar.classes()).toContain('w-rail')
    expect(sidebar.classes()).toContain('pt-rail-top')
    expect(globalThis.localStorage.getItem(SIDEBAR_RAIL_STORAGE_KEY)).toBe('true')
    expect(wrapper.findAll('[aria-label="Show sidebar"]')).toHaveLength(1)

    await wrapper.get('[aria-label="Show sidebar"]').trigger('click')
    await flushPromises()

    expect(sidebar.classes()).toContain('w-sidebar')
    expect(wrapper.find('[aria-label="Show sidebar"]').exists()).toBe(false)
    expect(globalThis.localStorage.getItem(SIDEBAR_RAIL_STORAGE_KEY)).toBe('false')
  })

  it('collapses with ⌘\\ and restores the stored width on the next mount', async () => {
    const wrapper = await mountAt('/dashboard')
    await pressRailShortcut()

    expect(wrapper.get('[data-testid="app-sidebar"]').classes()).toContain('w-rail')

    const restored = await mountAt('/dashboard')
    expect(restored.get('[data-testid="app-sidebar"]').classes()).toContain('w-rail')
  })

  it('opens the command palette from the search row', async () => {
    const wrapper = await mountAt('/dashboard')

    await wrapper.get('[data-testid="app-sidebar-search"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(true)
  })

  it('shows scan freshness and its one Rescan action in the footer', async () => {
    const wrapper = await mountAt('/dashboard')
    const footer = wrapper.get('[data-testid="app-sidebar-footer"]')

    expect(footer.text()).toContain('No scan has finished yet')
    expect(footer.get('button').text()).toBe('Rescan')
  })

  it('mounts a failed-scan banner in the shell and rescans from it', async () => {
    const bridge = stubRendererBridge()
    const wrapper = await mountAt('/dashboard')
    const store = useAppStateStore()

    store.ingest({
      ...appState(null),
      revision: 2,
      lastScanOutcome: { kind: 'failed', generation: 1, code: 'scan-failed' },
    })
    await flushPromises()

    const banner = wrapper.get('[role="alert"]')
    expect(banner.text()).toContain('The last scan did not finish.')
    expect(banner.text()).toContain('Counts below are from the scan before it.')

    await banner.get('button').trigger('click')
    await flushPromises()
    expect(rendererBridge().scan.start).toHaveBeenCalledTimes(1)
    expect(bridge.scan.start).toHaveBeenCalledTimes(1)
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
