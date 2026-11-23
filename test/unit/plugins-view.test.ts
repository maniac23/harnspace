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

/**
 * The Plugins screen against the renderer store (`docs/product/plan.md`, M2):
 * grouped by agent, manifest name, version, description and Reveal; OpenCode's
 * modules by name and location; an unreadable source degrading its group only;
 * and no enable, disable or write action anywhere.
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

const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'plugin',
  sourceId: 'plugins-root',
  id: 'build-tools',
  name: 'build-tools',
  path: '~/.claude/plugins/build-tools',
  manifest: { name: 'build-tools', version: '1.2.0', description: 'Lint and bundle a release.' },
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
  adapters,
  scan,
  backups: [],
  backupsPruned: 0,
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

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

describe('the Plugins screen', () => {
  it('groups plugins by agent with the manifest name, version, description, location and Reveal', async () => {
    const { wrapper } = await mountPlugins(baseScan())

    const groups = wrapper.findAll('[data-testid="plugin-group"]')
    expect(groups.map((group) => group.attributes('data-plugin-agent'))).toEqual(['claude-code', 'codex', 'opencode'])

    const claude = groups[0]
    expect(claude?.get('[data-testid="plugin-group-name"]').text()).toBe('Claude Code')
    expect(claude?.get('[data-testid="plugin-group-count"]').text()).toBe('1 plugin')
    expect(claude?.get('[data-testid="plugin-name"]').text()).toBe('build-tools')
    expect(claude?.get('[data-testid="plugin-version"]').text()).toBe('1.2.0')
    expect(claude?.get('[data-testid="plugin-description"]').text()).toBe('Lint and bundle a release.')
    expect(claude?.get('[data-testid="plugin-path"]').text()).toBe('~/.claude/plugins/build-tools')
    expect(claude?.get('[data-testid="plugin-reveal"]').text()).toBe('Reveal')
  })

  it('lists OpenCode’s modules by name and location, with no version or description', async () => {
    const { wrapper } = await mountPlugins(baseScan())
    const opencode = wrapper.get('[data-plugin-agent="opencode"]')

    expect(opencode.findAll('[data-testid="plugin-row"]')).toHaveLength(2)
    expect(opencode.findAll('[data-testid="plugin-name"]').map((name) => name.text())).toEqual(['guard', '@scope/lint'])
    expect(opencode.get('[data-testid="plugin-path"]').text()).toBe('~/.config/opencode/plugins/guard.ts')
    expect(opencode.find('[data-testid="plugin-version"]').exists()).toBe(false)
    expect(opencode.find('[data-testid="plugin-description"]').exists()).toBe(false)
  })

  it('degrades only the group whose plugin source could not be read', async () => {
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

    expect(wrapper.findAll('[data-testid="plugin-group"]')).toHaveLength(3)
    expect(
      wrapper.find('[data-plugin-agent="claude-code"]').find('[data-testid="plugin-group-unreadable"]').exists(),
    ).toBe(false)
    expect(wrapper.get('[data-plugin-agent="claude-code"]').findAll('[data-testid="plugin-row"]')).toHaveLength(1)

    const codex = wrapper.get('[data-plugin-agent="codex"]')
    expect(codex.get('[data-testid="plugin-group-unreadable"]').text()).toContain(
      'Could not read this agent’s plugin source',
    )
    expect(codex.find('[data-testid="plugin-group-reveal"]').exists()).toBe(true)
    expect(codex.find('[data-testid="plugin-row"]').exists()).toBe(false)
  })

  it('offers no enable, disable or write action anywhere', async () => {
    const { wrapper } = await mountPlugins(baseScan())

    const labels = wrapper.findAll('button').map((button) => button.text())
    expect(labels.length).toBeGreaterThan(0)
    for (const label of labels) expect(label).toMatch(/^(Reveal|Reveal in Finder|Rescan)$/)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('input').exists()).toBe(false)
  })

  it('explains a Broken plugin rather than showing only a folder name', async () => {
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
      resources: [resource({ manifest: undefined })],
    })

    const { wrapper } = await mountPlugins(scan)

    expect(wrapper.get('[data-testid="skill-status"]').text()).toBe('Broken')
    expect(wrapper.get('[data-testid="plugin-problem"]').text()).toContain(
      'There is no plugin manifest in this folder.',
    )
  })

  it('keeps a readable source’s plugins beside an unreadable sibling and says the list may be short', async () => {
    const scan = scanOf({
      agents: [
        observation({
          agentId: 'opencode',
          kinds: { skill: 'empty', plugin: 'unreadable', mcp: 'empty' },
          counts: { skill: 0, plugin: 1, mcp: 0 },
        }),
      ],
      installations: [
        installation({
          agentId: 'opencode',
          sourceId: 'plugins-config',
          name: 'guard',
          resourcePath: '~/.config/opencode/opencode.json',
          resolvedPath: '/fixture/.config/opencode/opencode.json',
        }),
      ],
      resources: [],
      problems: [
        {
          code: 'source-unreadable',
          severity: 'kind-unavailable',
          path: '~/.config/opencode/plugins',
          message: 'EACCES: permission denied',
        },
      ],
    })

    const { wrapper } = await mountPlugins(scan)
    const opencode = wrapper.get('[data-plugin-agent="opencode"]')

    expect(opencode.get('[data-testid="plugin-group-unreadable"]').text()).toContain('this list may be incomplete')
    expect(opencode.findAll('[data-testid="plugin-row"]')).toHaveLength(1)
    expect(opencode.get('[data-testid="plugin-name"]').text()).toBe('guard')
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

    expect(wrapper.get('[data-testid="plugins-empty-no-source"]').text()).toContain('No plugin folder was read')
    expect(wrapper.find('[data-testid="plugin-source"]').exists()).toBe(false)
  })

  it('names every plugin folder that was read when nothing is installed', async () => {
    const scan = scanOf({
      agents: [
        observation({
          kinds: { skill: 'empty', plugin: 'empty', mcp: 'empty' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ],
      resources: [],
      installations: [],
    })

    const { wrapper } = await mountPlugins(scan)

    expect(wrapper.get('[data-testid="plugins-empty"]').text()).toContain('No plugins found')
    expect(wrapper.get('[data-testid="plugin-source"]').text()).toContain('Claude Code')
    expect(wrapper.get('[data-testid="plugin-source"]').text()).toContain('~/.claude/plugins')
    expect(wrapper.get('[data-testid="plugins-empty"]').text()).toContain('Rescan')
  })

  it('is the no-scan state before the first import, and no-agents with an empty selection', async () => {
    const { wrapper: withoutScan } = await mountWithState(null)
    expect(withoutScan.get('[data-testid="plugins-no-scan"]').text()).toContain('No scan has finished yet')
    withoutScan.unmount()

    const { wrapper } = await mountWithState({
      ...appState(scanOf({})),
      settings: { theme: 'system', agentSelection: [] },
    })
    expect(wrapper.get('[data-testid="plugins-no-agents"]').text()).toContain('No agents are selected')
  })

  it('emphasises the group an attention link names', async () => {
    const { wrapper } = await mountPlugins(baseScan(), '/plugins?agent=codex&source=plugins-root')

    expect(wrapper.get('[data-plugin-agent="codex"]').classes()).toContain('bg-accent-tint')
    expect(wrapper.get('[data-plugin-agent="claude-code"]').classes()).not.toContain('bg-accent-tint')
  })
})
