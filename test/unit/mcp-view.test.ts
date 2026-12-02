// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import type { AppState } from '../../src/shared/ipc/state'
import type { Result } from '../../src/shared/ipc/envelope'
import { McpServerEntrySchema, type McpServerEntry } from '../../src/shared/mcp'
import {
  normaliseResourceName,
  type AgentObservation,
  type Installation,
  type ParsedResource,
  type ScanResult,
} from '../../src/shared/scan'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { availabilityOf } from '../support/scan-fixtures'

/**
 * The MCP screens against the renderer store (`docs/product/mcp-ux.md`): the
 * cross-agent table with per-agent presence and transport, the drill-down's
 * per-agent panels and snippets, Copy as JSON per agent, and every state.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor]

const observation = (overrides: Partial<AgentObservation> = {}): AgentObservation => ({
  agentId: 'claude-code',
  available: true,
  kinds: { skill: 'empty', plugin: 'empty', mcp: 'ok' },
  counts: { skill: 0, plugin: 0, mcp: 1 },
  ...overrides,
})

const ALL_AGENTS: readonly AgentObservation[] = [
  observation(),
  observation({ agentId: 'codex' }),
  observation({ agentId: 'opencode' }),
  observation({ agentId: 'cursor' }),
  observation({ agentId: 'copilot-vscode' }),
]

const entry = (overrides: Partial<McpServerEntry> = {}): McpServerEntry =>
  McpServerEntrySchema.parse({
    name: 'github',
    transport: 'stdio',
    enablement: 'unknown',
    command: 'npx',
    args: ['-y', 'server'],
    extra: {},
    ...overrides,
  })

const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'mcp',
  sourceId: 'mcp-native',
  id: 'github',
  name: 'github',
  path: '~/.claude.json',
  mcp: entry(),
  ...overrides,
})

const installation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'mcp-native',
  role: 'native',
  kind: 'mcp',
  name: 'github',
  resourcePath: '~/.claude.json',
  resolvedPath: '/fixture/.claude.json',
  status: 'detected',
  ...overrides,
})

const scanOf = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-21T10:00:00.000Z',
  completedAt: '2026-11-21T10:00:01.000Z',
  agents: [...ALL_AGENTS],
  resources: [
    resource({
      name: 'GitHub',
      mcp: entry({ name: 'GitHub', env: { GITHUB_TOKEN: { kind: 'masked', digest: '7a1c' } } }),
    }),
    resource({
      agentId: 'codex',
      sourceId: 'mcp-native',
      path: '~/.codex/config.toml',
      mcp: entry({ headers: { Authorization: { kind: 'masked', digest: '9f2e' } } }),
    }),
    resource({
      agentId: 'cursor',
      sourceId: 'mcp-native',
      name: 'linear',
      path: '~/.cursor/mcp.json',
      mcp: entry({ name: 'linear', transport: 'http', command: undefined, url: 'https://mcp.linear.app/mcp' }),
    }),
    resource({
      agentId: 'opencode',
      sourceId: 'mcp-native-json',
      name: 'linear',
      path: '~/.config/opencode/opencode.json',
      mcp: entry({ name: 'linear', transport: 'ws', command: undefined, url: 'wss://mcp.linear.app/socket' }),
    }),
  ],
  installations: [
    installation({ name: 'GitHub' }),
    installation({
      agentId: 'codex',
      sourceId: 'mcp-native',
      name: 'github',
      resourcePath: '~/.codex/config.toml',
      resolvedPath: '/fixture/.codex/config.toml',
    }),
    installation({
      agentId: 'cursor',
      sourceId: 'mcp-native',
      name: 'linear',
      resourcePath: '~/.cursor/mcp.json',
      resolvedPath: '/fixture/.cursor/mcp.json',
    }),
    installation({
      agentId: 'opencode',
      sourceId: 'mcp-native-json',
      name: 'linear',
      resourcePath: '~/.config/opencode/opencode.json',
      resolvedPath: '/fixture/.config/opencode/opencode.json',
    }),
  ],
  problems: [],
  counters: {
    filesRead: 4,
    sourcesRead: 4,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 4,
    shadowed: 0,
  },
  ...overrides,
})

const appState = (scan: ScanResult): AppState => ({
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: {
    theme: 'system',
    agentSelection: ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'],
  },
  availability: availabilityOf(scan),
  adapters,
  scan,
  lastScanOutcome: scan === null ? null : { kind: 'ok', generation: scan.generation },
  backups: [],
  backupsPruned: 0,
  recoveries: [],
})

interface Mounted {
  readonly wrapper: VueWrapper
  readonly router: Router
}

const mounted: VueWrapper[] = []
type CopyResult = Result<null>
const copyJson = vi.fn(async (): Promise<CopyResult> => ({ ok: true, data: null }))
const revealSource = vi.fn(async () => ({ ok: true as const, data: null }))

const mountWithState = async (state: AppState | null, path = '/mcp'): Promise<Mounted> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (state !== null) expect(useAppStateStore().ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()

  return { wrapper, router }
}

const mountMcp = (scan: ScanResult, path = '/mcp'): Promise<Mounted> => mountWithState(appState(scan), path)

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  copyJson.mockClear()
  revealSource.mockClear()
  delete (globalThis as { harnspace?: unknown }).harnspace
})

const rowKeys = (wrapper: VueWrapper): (string | undefined)[] =>
  wrapper.findAll('[data-testid="mcp-row"]').map((row) => row.attributes('data-mcp-key'))

const cellText = (wrapper: VueWrapper, key: string, agentId: string): string =>
  wrapper.get(`[data-mcp-key="${key}"] [data-agent="${agentId}"]`).text()

describe('the MCP table', () => {
  it('shows one row per trimmed name and one column per selected agent', async () => {
    const { wrapper } = await mountMcp(scanOf({}))

    expect(rowKeys(wrapper)).toEqual(['github', 'linear'])
    expect(wrapper.findAll('thead [data-mcp-column]').map((column) => column.attributes('data-mcp-column'))).toEqual([
      'claude-code',
      'codex',
      'opencode',
      'cursor',
      'copilot-vscode',
    ])
    const copilot = wrapper.get('thead [data-mcp-column="copilot-vscode"]')
    expect(copilot.text()).toContain('Copilot')
    expect(copilot.text()).toContain('Copilot in VS Code')

    const github = wrapper.get('[data-mcp-key="github"]')
    expect(github.get('[data-testid="mcp-name"]').text()).toBe('GitHub')
    expect(github.get('[data-testid="mcp-row-meta"]').text()).toBe('2 of 5 agents')
    expect(github.get('[data-testid="mcp-row-status"]').text()).toBe('Healthy')
  })

  it('filters by name without rewriting a cell, then offers a way back', async () => {
    const { wrapper } = await mountMcp(scanOf({}))
    const field = wrapper.get('[data-testid="mcp-filter"]')

    await field.setValue('line')
    expect(rowKeys(wrapper)).toEqual(['linear'])
    expect(cellText(wrapper, 'linear', 'opencode')).toBe('ws')

    await field.setValue('nothing')
    expect(rowKeys(wrapper)).toEqual([])
    expect(wrapper.get('[data-testid="mcp-no-match"]').text()).toContain('No servers match “nothing”.')

    await wrapper.get('[data-testid="mcp-clear-filter"]').trigger('click')
    expect(rowKeys(wrapper)).toEqual(['github', 'linear'])
  })

  it('focuses the filter with ⌘F and clears it with Esc', async () => {
    const { wrapper } = await mountMcp(scanOf({}))

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true }))
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="mcp-filter"]').element)

    await wrapper.get('[data-testid="mcp-filter"]').setValue('line')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()

    expect(rowKeys(wrapper)).toEqual(['github', 'linear'])
  })

  it('draws transport for a present agent, a dash for an absent one, and Unknown where it could not read', async () => {
    const unreadable = scanOf({
      agents: ALL_AGENTS.map((agent) =>
        agent.agentId === 'copilot-vscode'
          ? { ...agent, kinds: { ...agent.kinds, mcp: 'unreadable' }, counts: { ...agent.counts, mcp: 0 } }
          : agent,
      ),
    })
    const { wrapper } = await mountMcp(unreadable)

    expect(cellText(wrapper, 'github', 'claude-code')).toContain('stdio')
    expect(cellText(wrapper, 'github', 'opencode')).toBe('—')
    expect(cellText(wrapper, 'github', 'copilot-vscode')).toContain('Unknown')
    expect(wrapper.get('[data-mcp-key="github"] [data-agent="copilot-vscode"]').attributes('data-presence')).toBe(
      'unknown',
    )
    expect(wrapper.get('[data-mcp-column="copilot-vscode"]').text()).toContain('Unreadable')
    expect(wrapper.get('[data-testid="mcp-warning"]').text()).toContain('Copilot in VS Code')
    expect(wrapper.get('[data-mcp-key="github"] [data-testid="mcp-row-status"]').text()).toContain(
      'Status unavailable while a source is unread',
    )
  })

  it('keeps both agents’ transports on one row when they disagree', async () => {
    const { wrapper } = await mountMcp(scanOf({}))

    expect(cellText(wrapper, 'linear', 'cursor')).toBe('http')
    expect(cellText(wrapper, 'linear', 'opencode')).toBe('ws')
    expect(wrapper.find('[data-testid="mcp-row-problem"]').exists()).toBe(false)
  })

  it('draws a Broken entry with its problem instead of hiding the row', async () => {
    const scan = scanOf({
      resources: [
        resource({
          name: 'sentry',
          mcp: entry({ name: 'sentry', transport: 'unknown', url: 'https://example.test' }),
        }),
      ],
      installations: [
        installation({
          name: 'sentry',
          status: 'broken',
          problem: {
            code: 'entry-invalid',
            severity: 'resource-broken',
            path: '~/.claude.json',
            entry: 'sentry',
            message: 'a url with no type is not a transport this agent loads',
          },
        }),
      ],
    })
    const { wrapper } = await mountMcp(scan)

    const row = wrapper.get('[data-mcp-key="sentry"]')
    expect(row.get('[data-testid="mcp-cell-transport"]').text()).toBe('unknown')
    expect(row.text()).toContain('Broken')
    expect(row.get('[data-testid="mcp-row-problem"]').text()).toContain('This entry is not valid for this agent.')
    expect(row.get('[data-testid="mcp-row-status"]').text()).toBe('Broken')
  })

  it('opens the drill-down when a row is clicked and when its name is followed', async () => {
    const { wrapper, router } = await mountMcp(scanOf({}))

    await wrapper.get('[data-mcp-key="linear"]').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('mcp-detail')
    expect(router.currentRoute.value.params.name).toBe('linear')
    expect(wrapper.get('[data-testid="mcp-detail-name"]').text()).toBe('linear')
  })
})

describe('the MCP drill-down', () => {
  it('shows one panel per present agent, with its own labels and the JSON snippet', async () => {
    const { wrapper } = await mountMcp(scanOf({}), '/mcp/github')

    const panels = wrapper.findAll('[data-testid="mcp-entry"]')
    expect(panels.map((panel) => panel.attributes('data-mcp-entry'))).toEqual(['claude-code', 'codex'])
    expect(wrapper.get('[data-testid="mcp-detail-name"]').text()).toBe('GitHub')
    expect(wrapper.get('[data-testid="mcp-detail-meta"]').text()).toContain('2 of 5 agents')

    const claude = wrapper.get('[data-mcp-entry="claude-code"]')
    expect(claude.get('[data-testid="mcp-entry-agent"]').text()).toBe('Claude Code')
    expect(claude.get('[data-testid="mcp-entry-transport"]').text()).toBe('stdio')
    expect(claude.get('[data-testid="mcp-entry-enablement"]').text()).toBe('Enablement not read')
    expect(claude.get('[data-testid="mcp-fields"]').text()).toContain('GITHUB_TOKEN=•••• 7a1c')
    expect(claude.get('[data-testid="mcp-snippet"]').text()).toContain('"digest": "7a1c"')

    const codex = wrapper.get('[data-mcp-entry="codex"]')
    expect(codex.get('[data-testid="mcp-fields"]').text()).toContain('http_headers')
  })

  it('names a same-agent shadowed copy on the panel it is hidden behind', async () => {
    const base = scanOf({})
    const scan: ScanResult = {
      ...base,
      installations: [
        ...base.installations,
        installation({
          agentId: 'opencode',
          sourceId: 'mcp-native-jsonc',
          name: 'linear',
          resourcePath: '~/.config/opencode/opencode.jsonc',
          resolvedPath: '/fixture/.config/opencode/opencode.jsonc',
          shadowedBy: 'mcp-native-json',
        }),
      ],
    }

    const { wrapper } = await mountMcp(scan, '/mcp/linear')

    const caption = wrapper.get('[data-mcp-entry="opencode"] [data-testid="mcp-shadowed-copy"]')
    expect(caption.text()).toContain('Not loaded')
    expect(caption.text()).toContain('the copy at ~/.config/opencode/opencode.json takes precedence')
    expect(caption.text()).toContain('~/.config/opencode/opencode.jsonc')
  })

  it('copies one agent’s entry by identity and reports the mask', async () => {
    ;(globalThis as { harnspace?: unknown }).harnspace = { mcp: { copyJson } }
    const { wrapper } = await mountMcp(scanOf({}), '/mcp/github')

    await wrapper.get('[data-mcp-entry="codex"] [data-testid="mcp-copy"]').trigger('click')
    await flushPromises()

    expect(copyJson).toHaveBeenCalledWith({ agentId: 'codex', name: 'github' })
    expect(wrapper.get('[data-mcp-entry="codex"] [data-testid="mcp-copied"]').text()).toBe('Copied — values masked')
    expect(wrapper.find('[data-mcp-entry="claude-code"] [data-testid="mcp-copied"]').exists()).toBe(false)
  })

  it('reports a refused copy inline and never shows the success sentence', async () => {
    copyJson.mockResolvedValueOnce({ ok: false, error: { code: 'not-found' } })
    ;(globalThis as { harnspace?: unknown }).harnspace = { mcp: { copyJson } }
    const { wrapper } = await mountMcp(scanOf({}), '/mcp/github')

    await wrapper.get('[data-mcp-entry="codex"] [data-testid="mcp-copy"]').trigger('click')
    await flushPromises()

    const codex = wrapper.get('[data-mcp-entry="codex"]')
    expect(codex.get('[data-testid="mcp-copy-failed"]').text()).toBe(
      'Copy failed — nothing was written to the clipboard.',
    )
    expect(codex.find('[data-testid="mcp-copied"]').exists()).toBe(false)
    expect(wrapper.find('[data-mcp-entry="claude-code"] [data-testid="mcp-copy-feedback"]').exists()).toBe(false)
  })

  it('emphasises the attention panel named by agent and source, ignoring a stale source', async () => {
    const fresh = await mountMcp(scanOf({}), '/mcp/github?agent=codex&source=mcp-native')
    expect(fresh.wrapper.get('[data-mcp-entry="codex"]').classes()).toContain('bg-accent-tint')
    fresh.wrapper.unmount()

    const stale = await mountMcp(scanOf({}), '/mcp/github?agent=codex&source=elsewhere')
    expect(stale.wrapper.get('[data-mcp-entry="codex"]').classes()).not.toContain('bg-accent-tint')
  })

  it('offers Copy as JSON per agent and never copy-all', async () => {
    const { wrapper } = await mountMcp(scanOf({}), '/mcp/github')

    const labels = wrapper.findAll('button').map((button) => button.text())
    expect(labels.filter((label) => label === 'Copy as JSON')).toHaveLength(2)
    expect(labels).not.toContain('Copy all')
  })

  it('reveals the source file each panel came from', async () => {
    ;(globalThis as { harnspace?: unknown }).harnspace = { system: { reveal: revealSource } }
    const { wrapper } = await mountMcp(scanOf({}), '/mcp/github')

    await wrapper.get('[data-mcp-entry="claude-code"] [data-testid="mcp-reveal"]').trigger('click')
    await flushPromises()

    expect(revealSource).toHaveBeenCalledWith({
      kind: 'source',
      agentId: 'claude-code',
      sourceId: 'mcp-native',
    })
  })

  it('hides the snippet and Copy when the adapter does not support the MCP view', async () => {
    const noSnippet: AdapterDescriptor = {
      ...claudeCodeDescriptor,
      capabilities: { ...claudeCodeDescriptor.capabilities, mcpView: 'none' },
    }
    const { wrapper } = await mountWithState(
      {
        ...appState(scanOf({})),
        adapters: [noSnippet, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor],
      },
      '/mcp/github',
    )

    const claude = wrapper.get('[data-mcp-entry="claude-code"]')
    expect(claude.find('[data-testid="mcp-snippet"]').exists()).toBe(false)
    expect(claude.find('[data-testid="mcp-copy"]').exists()).toBe(false)
    expect(claude.text()).toContain('does not support the MCP view')
    expect(wrapper.get('[data-mcp-entry="codex"]').find('[data-testid="mcp-copy"]').exists()).toBe(true)
  })

  it('round-trips a name with spaces, a slash and a percent through the route param', async () => {
    const name = 'deploy / staging %'
    const key = normaliseResourceName(name)
    const scan = scanOf({
      resources: [resource({ name, mcp: entry({ name }) })],
      installations: [installation({ name })],
    })
    const { wrapper, router } = await mountMcp(scan, `/mcp/${encodeURIComponent(key)}`)

    expect(router.currentRoute.value.params.name).toBe(key)
    expect(wrapper.get('[data-testid="mcp-detail-name"]').text()).toBe(name)
    expect(wrapper.get('[data-testid="mcp-detail-meta"]').text()).toContain(key)
  })

  it('returns to the table with Esc and the back link', async () => {
    const { wrapper, router } = await mountMcp(scanOf({}), '/mcp/github')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('mcp')
    expect(wrapper.find('[data-testid="mcp-table"]').exists()).toBe(true)
  })

  it('renders NotFound for a name no agent holds', async () => {
    const { wrapper } = await mountMcp(scanOf({}), '/mcp/missing')

    expect(wrapper.get('[data-testid="not-found"]').text()).toContain('This screen does not exist')
  })
})

describe('the MCP states', () => {
  it('is the no-scan state before the first import, and no-agents with an empty selection', async () => {
    const { wrapper: withoutScan } = await mountWithState(null)
    expect(withoutScan.get('[data-testid="mcp-no-scan"]').text()).toContain('No scan has finished yet')
    withoutScan.unmount()

    const { wrapper } = await mountWithState({
      ...appState(scanOf({})),
      settings: { theme: 'system', agentSelection: [] },
    })
    expect(wrapper.get('[data-testid="mcp-no-agents"]').text()).toContain('No agents are selected')
  })

  it('names every configuration file that was read when nothing is configured', async () => {
    const { wrapper } = await mountMcp(scanOf({ resources: [], installations: [] }))

    expect(wrapper.get('[data-testid="mcp-empty"]').text()).toContain('No MCP servers found')
    expect(wrapper.get('[data-testid="mcp-source"]').text()).toContain('Claude Code')
    expect(wrapper.get('[data-testid="mcp-source"]').text()).toContain('~/.claude.json')
  })

  it('says no configuration file was read when no selected agent is available', async () => {
    const scan = scanOf({
      agents: [
        observation({
          available: false,
          kinds: { skill: 'unavailable', plugin: 'unavailable', mcp: 'unavailable' },
          counts: { skill: 0, plugin: 0, mcp: 0 },
        }),
      ],
      resources: [],
      installations: [],
    })
    const { wrapper } = await mountMcp(scan)

    expect(wrapper.get('[data-testid="mcp-empty-no-source"]').text()).toContain('No MCP configuration file was read')
  })
})
