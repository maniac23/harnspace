// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AppState } from '../../src/shared/ipc/state'
import type { AgentObservation, Installation, ParsedResource, ScanResult } from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { availabilityOf } from '../support/scan-fixtures'

/**
 * `docs/product/plugins-ux.md`'s interaction list, mounted against the
 * renderer store: one flat list, search and the agent facet, the route as the
 * selection, the detail's three contents sentences, and no write action
 * anywhere. The store is fed one pushed state; no channel is mocked.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor]

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'empty', plugin: 'ok', mcp: 'empty' },
  counts: { skill: 0, plugin: 1, mcp: 0 },
  ...overrides,
})

const installation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'plugins-root',
  role: 'native',
  kind: 'plugin',
  name: 'build-tools',
  resourcePath: '~/.claude/plugins/build-tools',
  resolvedPath: '/fixture/.claude/plugins/build-tools',
  status: 'detected',
  ...overrides,
})

const bundle = {
  contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 0 },
  modifiedAt: '2026-11-20T12:00:00.000Z',
}

const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'plugin',
  sourceId: 'plugins-root',
  id: 'build-tools',
  name: 'build-tools',
  path: '~/.claude/plugins/build-tools',
  manifest: { name: 'build-tools', version: '1.2.0', description: 'Lint and bundle a release.' },
  bundle,
  ...overrides,
})

const scanOf = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: [observation()],
  resources: [resource()],
  installations: [installation()],
  problems: [],
  counters: {
    filesRead: 1,
    sourcesRead: 1,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 1,
    shadowed: 0,
  },
  ...overrides,
})

const appState = (scan: ScanResult): AppState => ({
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection: ['claude-code', 'codex', 'opencode'] },
  availability: availabilityOf(scan),
  adapters,
  scan,
  lastScanOutcome: scan === null ? null : { kind: 'ok', generation: scan.generation },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
})

/** Claude and Codex with a manifest each, OpenCode with a module and a package. */
const baseScan = (): ScanResult =>
  scanOf({
    agents: [
      observation(),
      observation({ agentId: 'codex' }),
      observation({ agentId: 'opencode', counts: { skill: 0, plugin: 2, mcp: 0 } }),
    ],
    resources: [
      resource(),
      resource({
        agentId: 'codex',
        name: 'review-pack',
        path: '~/.codex/plugins/cache/market/review-pack/2.1.0',
        manifest: { name: 'review-pack', version: '2.1.0', description: 'Review a diff.' },
      }),
      resource({
        agentId: 'opencode',
        name: 'guard',
        path: '~/.config/opencode/plugins/guard.ts',
        manifest: { name: 'guard', version: '9.9.9', description: 'A module with a manifest anyway.' },
      }),
      resource({
        agentId: 'opencode',
        sourceId: 'plugins-config',
        name: '@scope/lint',
        path: '~/.config/opencode/opencode.json',
        manifest: { name: '@scope/lint', version: '3.0.0', description: 'A package from the config list.' },
      }),
    ],
    installations: [
      installation(),
      installation({
        agentId: 'codex',
        name: 'review-pack',
        resourcePath: '~/.codex/plugins/cache/market/review-pack/2.1.0',
        resolvedPath: '/fixture/.codex/plugins/cache/market/review-pack/2.1.0',
      }),
      installation({
        agentId: 'opencode',
        name: 'guard',
        resourcePath: '~/.config/opencode/plugins/guard.ts',
        resolvedPath: '/fixture/.config/opencode/plugins/guard.ts',
      }),
      installation({
        agentId: 'opencode',
        sourceId: 'plugins-config',
        name: '@scope/lint',
        resourcePath: '~/.config/opencode/opencode.json',
        resolvedPath: '/fixture/.config/opencode/opencode.json',
      }),
    ],
  })

interface Mounted {
  readonly wrapper: VueWrapper
  readonly router: Router
}

const mounted: VueWrapper[] = []

const mountWithState = async (state: AppState | null, path = '/plugins'): Promise<Mounted> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  // Seeded through the store's validating door, exactly as a push would be.
  if (state !== null) expect(useAppStateStore().ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()

  return { wrapper, router }
}

const mountPlugins = (scan: ScanResult, path = '/plugins'): Promise<Mounted> => mountWithState(appState(scan), path)

const keydown = (target: EventTarget, key: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

const rowNames = (wrapper: VueWrapper) => wrapper.findAll('[data-testid="plugin-name"]').map((name) => name.text())

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

describe('the Plugins screen', () => {
  it('lists one row per Installation in scan order, with the manifest facts and Reveal', async () => {
    const { wrapper } = await mountPlugins(baseScan())

    expect(wrapper.get('[data-testid="plugins-list"]').classes()).toEqual(
      expect.arrayContaining(['w-list-wide', 'max-w-1/2']),
    )
    expect(wrapper.get('[data-testid="plugins-count"]').text()).toBe('4 plugins')
    expect(rowNames(wrapper)).toEqual(['build-tools', 'review-pack', '@scope/lint', 'guard'])

    const first = wrapper.findAll('[data-testid="plugin-row"]')[0]
    expect(first?.attributes('data-plugin-key')).toContain('claude-code:plugins-root')
    expect(first?.get('[data-testid="plugin-name"]').text()).toBe('build-tools')
    expect(first?.text()).toContain('1.2.0')
    expect(first?.get('[data-testid="plugin-description"]').text()).toBe('Lint and bundle a release.')
    expect(first?.text()).toContain('~/.claude/plugins/build-tools')
    expect(first?.text()).toContain('2 skills')
    expect(first?.get('[data-testid="plugin-reveal"]').text()).toBe('Reveal')
    expect(first?.get('[data-testid="plugin-reveal"] svg').classes()).toContain('lucide-folder-open')
    // The caller's test id, class and arbitrary data attribute reach the button
    // that `RevealButton` renders.
    expect(first?.get('[data-testid="plugin-reveal"]').classes()).toContain('shrink-0')
    expect(first?.get('[data-testid="plugin-reveal"]').attributes('data-plugin-key')).toBe(
      first?.attributes('data-plugin-key'),
    )
    // Reveal is a sibling of the link, never a control inside it.
    expect(first?.get('[data-testid="plugin-reveal"]').element.closest('a')).toBeNull()
    expect(wrapper.find('[data-testid="plugin-group"]').exists()).toBe(false)
  })

  it('opens the detail from the row and keeps the selection as the route', async () => {
    const { wrapper, router } = await mountPlugins(baseScan())

    await wrapper.get('[data-testid="plugin-row-link"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/plugins/claude-code/build-tools/1.2.0')
    expect(wrapper.get('[data-testid="plugin-detail-name"]').text()).toBe('build-tools')
    expect(wrapper.get('[data-testid="plugin-detail-description"]').text()).toBe('Lint and bundle a release.')
    expect(wrapper.get('[data-testid="plugin-source"]').text()).toContain('Claude Code')
    expect(wrapper.get('[data-testid="plugin-detail-path"]').text()).toBe('~/.claude/plugins/build-tools')
    expect(wrapper.get('[data-testid="plugin-last-modified"]').text()).toBe('20 Nov 2026')
    expect(wrapper.get('[data-testid="plugin-contents"]').text()).toContain('2 skills')
    expect(wrapper.get('[data-testid="plugin-contents"]').text()).toContain('1 command')
    expect(wrapper.get('[data-testid="plugin-preview"]').text()).toContain('# Build-tools')
    expect(wrapper.findAll('[data-testid="plugin-row"][data-selected="true"]')).toHaveLength(1)
  })

  it('puts the folder glyph and a title on the detail reveal, never the external-link arrow', async () => {
    const { wrapper } = await mountPlugins(baseScan(), '/plugins/claude-code/build-tools/1.2.0')

    const reveal = wrapper.get('[data-testid="plugin-detail-reveal"]')
    expect(reveal.attributes('aria-label')).toBe('Reveal build-tools in Finder')
    expect(reveal.attributes('title')).toBe('Reveal build-tools in Finder')
    expect(reveal.get('svg').classes()).toContain('lucide-folder-open')
    // 14px, explicitly opted out of Button's 16px `[&_svg]` default.
    expect(reveal.get('svg').classes()).toContain('size-3.5')
    expect(wrapper.find('svg.lucide-external-link').exists()).toBe(false)
  })

  it('previews the manifest projection and resets to Overview when the bundle changes', async () => {
    const { wrapper } = await mountPlugins(baseScan(), '/plugins/claude-code/build-tools/1.2.0')

    await wrapper.get('[data-preview="manifest"]').trigger('click')
    expect(wrapper.get('[data-testid="plugin-preview"]').text()).toContain('"name": "build-tools"')
    expect(wrapper.get('[data-testid="plugin-preview"]').text()).toContain('"version": "1.2.0"')

    await wrapper.get('[data-testid="plugin-row-link"][href*="review-pack"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-preview="overview"]').attributes('aria-pressed')).toBe('true')
  })

  it('searches names and descriptions, and narrows the agent chips after the text filter', async () => {
    const { wrapper } = await mountPlugins(baseScan())

    await wrapper.get('[data-testid="plugins-filter"]').setValue('lint')

    expect(rowNames(wrapper)).toEqual(['build-tools', '@scope/lint'])
    expect(wrapper.get('[data-facet="all"]').text()).toContain('2')
    expect(wrapper.get('[data-facet="codex"]').text()).toContain('0')
    expect(wrapper.get('[data-facet="opencode"]').text()).toContain('1')

    await wrapper.get('[data-facet="codex"]').trigger('click')

    expect(wrapper.get('[data-testid="plugins-no-match"]').text()).toContain('No plugins match “lint”.')
    expect(wrapper.get('[data-testid="plugins-clear-filter"]').text()).toBe('Clear the filter')

    await wrapper.get('[data-testid="plugins-clear-filter"]').trigger('click')

    expect((wrapper.get('[data-testid="plugins-filter"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-facet="all"]').attributes('aria-pressed')).toBe('true')
    expect(rowNames(wrapper)).toHaveLength(4)
  })

  it('keeps the detail and the route when the filter hides the selected row', async () => {
    const { wrapper, router } = await mountPlugins(baseScan(), '/plugins/claude-code/build-tools/1.2.0')

    await wrapper.get('[data-testid="plugins-filter"]').setValue('review-pack')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/plugins/claude-code/build-tools/1.2.0')
    expect(wrapper.get('[data-testid="plugin-detail-name"]').text()).toBe('build-tools')
    expect(rowNames(wrapper)).toEqual(['review-pack'])
  })

  it('keeps a shadowed row visible, captioned and counted', async () => {
    const scan = scanOf({
      installations: [
        installation(),
        installation({
          sourceId: 'plugins-compat',
          resourcePath: '~/.claude/plugins/compat/build-tools',
          resolvedPath: '/fixture/.claude/plugins/compat/build-tools',
          shadowedBy: 'plugins-root',
        }),
      ],
    })

    const { wrapper } = await mountPlugins(scan)

    expect(wrapper.get('[data-testid="plugins-count"]').text()).toBe('2 plugins')
    expect(wrapper.findAll('[data-testid="plugin-row"]')).toHaveLength(2)
    expect(wrapper.get('[data-testid="plugin-row-shadowed"]').text()).toContain(
      'the copy at ~/.claude/plugins/build-tools takes precedence',
    )
    expect(wrapper.findAll('[data-testid="plugin-row-link"]')[1]?.attributes('href')).toBe(
      '/plugins/claude-code/build-tools?source=plugins-compat',
    )
  })

  it('names the copy that takes precedence when a shadowed row opens its own detail', async () => {
    const scan = scanOf({
      installations: [
        installation(),
        installation({
          sourceId: 'plugins-compat',
          resourcePath: '~/.claude/plugins/compat/build-tools',
          resolvedPath: '/fixture/.claude/plugins/compat/build-tools',
          shadowedBy: 'plugins-root',
        }),
      ],
    })

    const { wrapper } = await mountPlugins(scan, '/plugins/claude-code/build-tools?source=plugins-compat')

    expect(wrapper.get('[data-testid="plugin-detail-path"]').text()).toBe('~/.claude/plugins/compat/build-tools')
    expect(wrapper.get('[data-testid="plugin-shadowed-caption"]').text()).toContain(
      'the copy at ~/.claude/plugins/build-tools takes precedence',
    )
  })

  it('shows Broken and its problem, and says the contents are unknown rather than empty', async () => {
    const scan = scanOf({
      installations: [
        installation({
          status: 'broken',
          problem: {
            code: 'missing-manifest',
            severity: 'resource-broken',
            path: '~/.claude/plugins/build-tools/.claude-plugin/plugin.json',
            message: 'the plugin has no manifest',
          },
        }),
      ],
      resources: [resource({ manifest: undefined, bundle: undefined })],
    })

    const { wrapper } = await mountPlugins(scan, '/plugins/claude-code/build-tools')

    expect(wrapper.get('[data-testid="skill-status"]').text()).toBe('Broken')
    expect(wrapper.get('[data-testid="plugin-problem"]').text()).toContain(
      'There is no plugin manifest in this folder.',
    )
    expect(wrapper.get('[data-testid="plugin-broken-notice"]').text()).toContain('Broken.')
    expect(wrapper.get('[data-testid="plugins-detail-pane"] [data-testid="plugin-contents-fallback"]').text()).toBe(
      'Contents unknown — the manifest could not be read.',
    )
    expect(wrapper.find('[data-testid="plugin-preview"]').exists()).toBe(false)
  })

  it('says an empty bundle is empty and still previews its manifest', async () => {
    const scan = scanOf({
      resources: [
        resource({
          name: 'noop',
          manifest: { name: 'noop', version: '1.0.0' },
          bundle: {
            contents: { skills: 0, commands: 0, agents: 0, hooks: 0, mcpServers: 0 },
            modifiedAt: '2026-11-20T12:00:00.000Z',
          },
        }),
      ],
    })
    scan.installations = [installation({ name: 'noop' })]

    const { wrapper } = await mountPlugins(scan, '/plugins/claude-code/noop')

    expect(wrapper.get('[data-testid="plugins-detail-pane"] [data-testid="plugin-contents-fallback"]').text()).toBe(
      'Nothing inside — no skills, commands, subagents, hooks or MCP servers.',
    )
    expect(wrapper.find('[data-testid="plugin-preview"]').exists()).toBe(true)
  })

  it('says a summary-only bundle has no manifest to preview', async () => {
    const { wrapper } = await mountPlugins(baseScan(), '/plugins/opencode/guard')

    expect(wrapper.get('[data-testid="plugin-detail-name"]').text()).toBe('guard')
    expect(wrapper.get('[data-testid="plugins-detail-pane"] [data-testid="plugin-contents-fallback"]').text()).toBe(
      'Contents not read — this agent’s plugins have no bundle manifest.',
    )
    expect(wrapper.text()).toContain('This agent reads only a name and a location')
    expect(wrapper.find('[data-testid="plugin-preview"]').exists()).toBe(false)
  })

  it('warns once for an unreadable source and reads its chip as a dash, not zero', async () => {
    const scan = baseScan()
    scan.agents = scan.agents.map((agent) =>
      agent.agentId === 'codex'
        ? { ...agent, kinds: { ...agent.kinds, plugin: 'unreadable' }, counts: { ...agent.counts, plugin: 0 } }
        : agent,
    )
    scan.installations = scan.installations.filter((row) => row.agentId !== 'codex')
    scan.resources = scan.resources.filter((row) => row.agentId !== 'codex')
    scan.problems = [
      {
        code: 'source-unreadable',
        severity: 'kind-unavailable',
        path: '~/.codex/plugins/cache',
        message: 'EACCES: permission denied',
      },
    ]

    const { wrapper } = await mountPlugins(scan)

    const warning = wrapper.get('[data-testid="plugins-source-warning"]')
    expect(warning.text()).toContain('Codex’s plugin folder could not be read')
    expect(warning.find('button').text()).toBe('Reveal in Finder')
    expect(wrapper.get('[data-facet="codex"]').text()).toContain('—')
    expect(wrapper.get('[data-facet="claude-code"]').text()).toContain('1')
  })

  it('does not navigate from Reveal and names the row it belongs to', async () => {
    const { wrapper, router } = await mountPlugins(baseScan(), '/plugins/claude-code/build-tools/1.2.0')

    await wrapper.get('[data-testid="plugin-reveal"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/plugins/claude-code/build-tools/1.2.0')
    expect(wrapper.get('[data-testid="plugin-reveal"]').attributes('title')).toBe('Reveal build-tools in Finder')
  })

  it('clears the filters on Esc before it clears the selection', async () => {
    const { wrapper, router } = await mountPlugins(baseScan(), '/plugins/claude-code/build-tools/1.2.0')
    const filter = wrapper.get('[data-testid="plugins-filter"]')

    await filter.setValue('lint')
    await wrapper.get('[data-facet="claude-code"]').trigger('click')

    keydown(document.body, 'f', { metaKey: true })
    expect(document.activeElement).toBe(filter.element)

    keydown(filter.element, 'Escape')
    await flushPromises()

    expect((filter.element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-facet="all"]').attributes('aria-pressed')).toBe('true')
    expect(router.currentRoute.value.fullPath).toBe('/plugins/claude-code/build-tools/1.2.0')

    // With focus outside the field, Esc still clears the active filters before
    // it clears the selection.
    await filter.setValue('lint')
    keydown(wrapper.get('[data-testid="plugins-list"]').element, 'Escape')
    await flushPromises()

    expect((filter.element as HTMLInputElement).value).toBe('')
    expect(router.currentRoute.value.fullPath).toBe('/plugins/claude-code/build-tools/1.2.0')

    keydown(wrapper.get('[data-testid="plugins-list"]').element, 'Escape')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/plugins')
    expect(wrapper.get('[data-testid="plugins-placeholder"]').text()).toContain('No plugin selected')
  })

  it('explains a stale selection and clears it back to the section route', async () => {
    const { wrapper, router } = await mountPlugins(baseScan(), '/plugins/claude-code/gone')

    expect(wrapper.get('[data-testid="plugin-stale"]').text()).toContain('No longer in the last scan')
    expect(wrapper.get('[data-testid="plugin-stale"]').text()).toContain('gone')

    await wrapper.get('[data-testid="plugin-stale-clear"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/plugins')
  })

  it('offers no enable, disable, install or remove action anywhere', async () => {
    const { wrapper } = await mountPlugins(baseScan())

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/\b(enable|disable|install plugin|remove plugin)\b/i)
  })

  it('says no folder was read when no selected agent is available', async () => {
    const scan = scanOf({
      agents: [
        observation({
          available: false,
          kinds: { skill: 'unavailable', plugin: 'unavailable', mcp: 'unavailable' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ],
      installations: [],
      resources: [],
    })

    const { wrapper } = await mountPlugins(scan)

    expect(wrapper.get('[data-testid="plugins-empty-list"]').text()).toContain('No plugin folder was read')
  })

  it('names every plugin folder that was read when nothing is installed', async () => {
    const scan = scanOf({
      agents: [
        observation({
          kinds: { skill: 'empty', plugin: 'empty', mcp: 'empty' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
        observation({
          agentId: 'opencode',
          kinds: { skill: 'empty', plugin: 'empty', mcp: 'empty' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ],
      resources: [],
      installations: [],
    })

    const { wrapper } = await mountPlugins(scan)

    const empty = wrapper.get('[data-testid="plugins-empty-list"]')
    expect(empty.text()).toContain('No plugins found')
    expect(empty.text()).toContain('~/.claude/plugins')
    expect(empty.text()).toContain('~/.config/opencode/plugins')
    expect(empty.text()).not.toContain('opencode.json')
    expect(empty.text()).toContain('Rescan')
  })

  it('is the no-scan state before the first import and no-agents with an empty selection', async () => {
    const { wrapper: withoutScan } = await mountWithState(null)
    expect(withoutScan.get('[data-testid="plugins-empty-list"]').text()).toContain('No scan yet')
    expect(withoutScan.get('[data-testid="plugins-placeholder"]').text()).toContain('No plugin selected')
    withoutScan.unmount()

    const { wrapper } = await mountWithState({
      ...appState(scanOf({})),
      settings: { theme: 'system', agentSelection: [] },
    })
    expect(wrapper.get('[data-testid="plugins-no-agents"]').text()).toContain('No agents are selected')
  })
})
