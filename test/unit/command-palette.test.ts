// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import type { AgentId } from '../../src/shared/agents'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { rendererBridge, stubRendererBridge } from '../support/renderer-bridge'
import { appState, installation, resource, scanOf } from '../support/scan-fixtures'

/**
 * The command palette `skills-ux.md` defines: one app-wide overlay, a named
 * listbox rather than a dialog, label-only filtering, a keyboard model of
 * arrows and Return, and commands that run without a confirmation of their own.
 */

const allAgents: AgentId[] = ['claude-code', 'codex', 'opencode']

const mounted: VueWrapper[] = []

const mountAt = async (
  path = '/dashboard',
  scan = scanOf(),
  agentSelection = allAgents,
): Promise<{ wrapper: VueWrapper; router: Router }> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useAppStateStore()
  expect(store.ingest(appState(scan, agentSelection))).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

const press = async (key: string, options: KeyboardEventInit = {}): Promise<void> => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }))
  await flushPromises()
}

const mountAndOpen = async (
  path = '/dashboard',
  scan = scanOf(),
  agentSelection = allAgents,
): Promise<{ wrapper: VueWrapper; router: Router }> => {
  const mountedApp = await mountAt(path, scan, agentSelection)
  await press('k', { metaKey: true })
  return mountedApp
}

const option = (wrapper: VueWrapper, label: string) =>
  wrapper.findAll('[role="option"]').find((candidate) => candidate.text().includes(label))

const activeOption = (wrapper: VueWrapper) => {
  const input = wrapper.get('[data-testid="command-palette-input"]')
  const id = input.attributes('aria-activedescendant')
  return id === undefined ? undefined : wrapper.find(`#${id}`)
}

beforeEach(() => {
  stubRendererBridge()
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the command palette', () => {
  it('opens on ⌘K, focuses its field, and closes on ⌘K again', async () => {
    const { wrapper } = await mountAndOpen()

    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('[data-testid="command-palette-input"]').element)

    await press('k', { metaKey: true })
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)
  })

  it('owns exactly one global capture keydown listener, whichever surface opens it', async () => {
    const addEventListener = vi.spyOn(window, 'addEventListener')

    await mountAt()

    const captureKeydown = addEventListener.mock.calls.filter(
      ([type, , options]) => type === 'keydown' && options === true,
    )
    expect(captureKeydown).toHaveLength(1)
  })

  it('opens from the sidebar search row and keeps ⌘K as the same open state', async () => {
    const { wrapper } = await mountAt()

    await wrapper.get('[data-testid="app-sidebar-search"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('[data-testid="command-palette-input"]').element)

    await press('k', { metaKey: true })
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)
  })

  it('rescans from the sidebar footer without opening the palette', async () => {
    const { wrapper, router } = await mountAt('/skills')
    const bridge = rendererBridge()

    await wrapper.get('[data-testid="app-sidebar-footer"] button').trigger('click')
    await flushPromises()

    expect(bridge.scan.start).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)
    expect(router.currentRoute.value.path).toBe('/skills')
  })

  it('is a listbox with an accessible name, not a dialog or a focus trap', async () => {
    const { wrapper } = await mountAndOpen()
    const listbox = wrapper.get('[role="listbox"]')
    const input = wrapper.get('[data-testid="command-palette-input"]')
    const panel = wrapper.get('[data-testid="command-palette-panel"]')

    expect(input.attributes('type')).toBe('text')
    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-label')).toBe('Commands')
    expect(input.attributes('aria-controls')).toBe('command-palette-commands')
    expect(wrapper.get('[data-testid="command-palette"]').get('kbd').text()).toBe('Esc')
    expect(listbox.attributes('aria-label')).toBe('Commands')
    expect(panel.attributes('role')).toBeUndefined()
    expect(panel.attributes('aria-modal')).toBeUndefined()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('filters command labels only, never skill names', async () => {
    const { wrapper } = await mountAndOpen(
      '/dashboard',
      scanOf({ resources: [resource()], installations: [installation()] }),
    )
    const input = wrapper.get('[data-testid="command-palette-input"]')

    await input.setValue('deploy')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
    expect(wrapper.text()).toContain('No commands match')

    await input.setValue('plugins')
    expect(wrapper.findAll('[role="option"]').map((candidate) => candidate.text())).toEqual(['Go to Plugins'])
  })

  it('moves with the arrow keys and skips the disabled Reveal command', async () => {
    const { wrapper } = await mountAndOpen()

    expect(activeOption(wrapper)?.text()).toContain('Install skill…')

    await wrapper.get('[data-testid="command-palette-input"]').trigger('keydown', { key: 'ArrowDown' })
    expect(activeOption(wrapper)?.text()).toContain('Rescan now')

    await wrapper.get('[data-testid="command-palette-input"]').trigger('keydown', { key: 'ArrowDown' })
    expect(activeOption(wrapper)?.text()).toContain('Go to Dashboard')
  })

  it('runs the highlighted navigation command on Return and closes', async () => {
    const { wrapper, router } = await mountAndOpen()
    const input = wrapper.get('[data-testid="command-palette-input"]')

    await input.setValue('plugins')
    await flushPromises()
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/plugins')
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)
  })

  it('dismisses on Escape and on a scrim click', async () => {
    const { wrapper } = await mountAndOpen()

    await press('Escape')
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)

    await press('k', { metaKey: true })
    await wrapper.get('[data-testid="command-palette-scrim"]').trigger('click')
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)
  })

  it('runs Rescan now through the bridge and stays on the current screen', async () => {
    const { wrapper, router } = await mountAndOpen('/skills')
    const bridge = rendererBridge()

    await option(wrapper, 'Rescan now')?.trigger('click')
    await flushPromises()

    expect(bridge.scan.start).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.path).toBe('/skills')
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)
  })

  it('keeps Reveal disabled without a selection and reveals the query-named installation', async () => {
    const scan = scanOf({
      resources: [resource()],
      installations: [
        installation(),
        installation({
          agentId: 'codex',
          resourcePath: '~/.codex/skills/deploy',
          resolvedPath: '/fixture/.codex/skills/deploy',
          shadowedBy: '~/.claude/skills/deploy',
        }),
      ],
    })
    const { wrapper, router } = await mountAndOpen('/dashboard', scan)
    const bridge = rendererBridge()

    expect(option(wrapper, 'Reveal selected skill in Finder')?.attributes('aria-disabled')).toBe('true')

    await press('Escape')
    await router.push({
      path: '/skills/deploy',
      query: { agent: 'codex', source: 'skills-native' },
    })
    await flushPromises()
    await press('k', { metaKey: true })

    const reveal = option(wrapper, 'Reveal selected skill in Finder')
    expect(reveal?.attributes('aria-disabled')).toBeUndefined()
    await reveal?.trigger('click')
    await flushPromises()

    expect(bridge.system.reveal).toHaveBeenCalledWith({
      kind: 'installation',
      agentId: 'codex',
      sourceId: 'skills-native',
      resourceName: 'deploy',
    })
  })

  it('disables Install while no agents are selected', async () => {
    const { wrapper } = await mountAndOpen('/dashboard', scanOf(), [])

    expect(option(wrapper, 'Install skill…')?.attributes('aria-disabled')).toBe('true')
  })

  it('offers only the agents still selected in Settings', async () => {
    const { wrapper } = await mountAndOpen('/dashboard', scanOf(), ['claude-code'])

    await option(wrapper, 'Install skill…')?.trigger('click')

    const targets = wrapper.findAll('[data-testid="palette-install-target"]')
    expect(targets).toHaveLength(1)
    expect(targets[0]?.attributes('data-agent-id')).toBe('claude-code')
  })

  it('opens the install targets from the palette and previews without navigating', async () => {
    const { wrapper, router } = await mountAndOpen('/dashboard')
    const bridge = rendererBridge()

    await option(wrapper, 'Install skill…')?.trigger('click')
    expect(wrapper.get('[data-testid="palette-install-targets"]').attributes('role')).toBe('menu')
    expect(document.activeElement?.getAttribute('data-agent-id')).toBe('claude-code')

    await wrapper
      .get('[data-testid="palette-install-target"][data-agent-id="claude-code"]')
      .trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement?.getAttribute('data-agent-id')).toBe('codex')

    await wrapper.get('[data-testid="palette-install-target"][data-agent-id="opencode"]').trigger('click')
    await flushPromises()

    expect(bridge.writes.previewInstall).toHaveBeenCalledWith({ agentId: 'opencode' })
    expect(router.currentRoute.value.path).toBe('/dashboard')
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="write-sheet"]').attributes('data-operation')).toBe('install')
  })
})
