// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { AppState } from '../../src/shared/ipc/state'
import type { AgentObservation, Installation, ParsedResource, ScanResult } from '../../src/shared/scan'
import type { PlanEntry, WritePlan } from '../../src/shared/write'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import { availabilityOf } from '../support/scan-fixtures'

/**
 * The remove flow `skills-ux.md` defines, mounted against the store and a
 * stubbed bridge: Remove lives only on an Installation row, the preview lists
 * every path and every other reader, the destructive button is the confirm with
 * Cancel as the default, and the outcome names the backup the removal keeps.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor, cursorDescriptor, copilotVscodeDescriptor]

const observation = (agentId: AgentObservation['agentId'], isAvailable = true): AgentObservation => ({
  agentId,
  available: isAvailable,
  kinds: { skill: 'ok', plugin: 'empty', mcp: 'empty' },
  counts: { skill: 0, plugin: 0, mcp: 0 },
})

const installation = (overrides: Partial<Installation> = {}): Installation => ({
  agentId: 'claude-code',
  sourceId: 'skills-native',
  role: 'native',
  kind: 'skill',
  name: 'deploy',
  resourcePath: '~/.claude/skills/deploy',
  resolvedPath: '/fixture/.claude/skills/deploy',
  status: 'managed',
  managed: { installedAt: '2026-11-12T09:14:00.000Z', origin: '~/.origins/deploy' },
  ...overrides,
})

const resource = (overrides: Partial<ParsedResource> = {}): ParsedResource => ({
  agentId: 'claude-code',
  kind: 'skill',
  sourceId: 'skills-native',
  id: 'deploy',
  name: 'deploy',
  description: 'Ship a release.',
  path: '~/.claude/skills/deploy',
  files: [
    { path: '~/.claude/skills/deploy/SKILL.md', size: 320 },
    { path: '~/.claude/skills/deploy/reference.md', size: 80 },
  ],
  frontmatter: { name: 'deploy', description: 'Ship a release.' },
  ...overrides,
})

const scanOf = (overrides: Partial<ScanResult> = {}): ScanResult => ({
  generation: 1,
  startedAt: '2026-11-22T10:00:00.000Z',
  completedAt: '2026-11-22T10:00:01.000Z',
  agents: [observation('claude-code'), observation('codex'), observation('opencode')],
  resources: [],
  installations: [],
  problems: [],
  counters: {
    filesRead: 0,
    sourcesRead: 3,
    sourcesAbsent: 0,
    sourcesUnreadable: 0,
    installationsProduced: 0,
    shadowed: 0,
  },
  ...overrides,
})

const appState = (scan: ScanResult, revision = 1): AppState => ({
  revision,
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

const mergeEntry = (path: string, size = 40): PlanEntry => ({
  path,
  type: 'file',
  mode: 0o644,
  size,
  hash: `sha256:${path}`,
  action: 'delete',
})

const removePlan = (overrides: Partial<WritePlan> = {}): WritePlan => ({
  kind: 'remove',
  agentId: 'claude-code',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '/fixture/.claude/skills/deploy',
  entries: [
    { path: '', type: 'dir', mode: 0o755, action: 'delete' },
    mergeEntry('SKILL.md', 320),
    mergeEntry('reference.md', 80),
    { path: 'scripts', type: 'dir', mode: 0o755, action: 'delete' },
  ],
  fileCount: 2,
  totalBytes: 400,
  targetStatus: 'managed',
  otherReaders: [],
  conflicts: [],
  warnings: [],
  expectedTargetHash: 'sha256:tree',
  origin: { kind: 'local-path', path: '~/.origins/deploy' },
  ...overrides,
})

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

interface BridgeStub {
  readonly writes: {
    readonly previewInstall: ReturnType<typeof vi.fn>
    readonly previewRemove: ReturnType<typeof vi.fn>
    readonly execute: ReturnType<typeof vi.fn>
  }
  readonly system: { readonly reveal: ReturnType<typeof vi.fn> }
}

const bridgeNow = (): BridgeStub => (globalThis as unknown as { harnspace: BridgeStub }).harnspace

const stubBridge = (): BridgeStub => {
  const bridge: BridgeStub = {
    writes: {
      previewInstall: vi.fn(async () => ({ ok: true, data: { kind: 'cancelled' } })),
      previewRemove: vi.fn(async () => ({
        ok: true,
        data: { kind: 'planned', planId: 'plan_1', plan: removePlan() },
      })),
      execute: vi.fn(async () => ({ ok: true, data: { status: 'committed', pruned: 0 } })),
    },
    system: { reveal: vi.fn(async () => ({ ok: true, data: null })) },
  }
  vi.stubGlobal('harnspace', bridge)
  return bridge
}

const mounted: VueWrapper[] = []

const mountSkills = async (
  state = appState(scanOf({ installations: [installation()], resources: [resource()] })),
  path = '/skills/deploy',
): Promise<{
  wrapper: VueWrapper
  store: ReturnType<typeof useAppStateStore>
  router: ReturnType<typeof createRouter>
}> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useAppStateStore()
  expect(store.ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, store, router }
}

const openActions = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.get('[data-testid="installation-actions"]').trigger('click')
  await flushPromises()
}

const openRemove = async (wrapper: VueWrapper): Promise<void> => {
  await openActions(wrapper)
  await wrapper.get('[data-testid="installation-remove"]').trigger('click')
  await flushPromises()
}

beforeEach(() => {
  stubBridge()
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('removing an Installation', () => {
  it('offers Remove only from an Installation row, never from the skill list', async () => {
    const { wrapper } = await mountSkills()

    expect(wrapper.find('[data-testid="remove-confirm"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="skill-row"] [data-testid="installation-remove"]').exists()).toBe(false)

    await openActions(wrapper)
    expect(wrapper.find('[data-testid="installation-remove"]').exists()).toBe(true)

    await wrapper.get('[data-testid="installation-remove"]').trigger('click')
    await flushPromises()
    expect(bridgeNow().writes.previewRemove).toHaveBeenCalledWith({
      agentId: 'claude-code',
      sourceId: 'skills-native',
      resourceName: 'deploy',
    })
  })

  it('lists every path, names the creator, and makes Cancel the default', async () => {
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    expect(wrapper.get('[data-testid="write-sheet-title"]').text()).toBe('Remove skill')
    expect(wrapper.get('[data-testid="remove-target-path"]').text()).toBe('~/.claude/skills/deploy')
    // The target is the Target row; every path below it, directories included,
    // is listed and counted.
    expect(wrapper.get('[data-testid="remove-paths-count"]').text()).toBe('3 paths will be deleted')
    expect(wrapper.findAll('[data-testid="remove-path"]').map((path) => path.text())).toEqual([
      '~/.claude/skills/deploy/SKILL.md',
      '~/.claude/skills/deploy/reference.md',
      '~/.claude/skills/deploy/scripts',
    ])
    expect(wrapper.get('[data-testid="remove-created-by"]').text()).toContain('Harnspace, from ~/.origins/deploy')

    const confirm = wrapper.get('[data-testid="remove-confirm"]')
    const cancel = wrapper.get('[data-testid="remove-cancel"]')
    expect(confirm.text()).toBe('Remove')
    expect(confirm.attributes('data-variant')).toBe('destructive')
    expect(document.activeElement).toBe(cancel.element)
    expect(bridgeNow().writes.execute).not.toHaveBeenCalled()
  })

  it('names every other reader and labels the confirm Remove anyway', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewRemove.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: removePlan({
          agentId: 'codex',
          sourceId: 'skills-native',
          targetPath: '/fixture/.agents/skills/deploy',
          otherReaders: [
            { agentId: 'copilot-vscode', sourceId: 'skills-compat-agents', availability: 'available' },
            { agentId: 'cursor', sourceId: 'skills-compat-agents', availability: 'available' },
            { agentId: 'opencode', sourceId: 'skills-compat-agents', availability: 'available' },
          ],
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    const sentence = wrapper.get('[data-testid="remove-readers"]').text()
    expect(sentence).toContain('Copilot in VS Code, Cursor and OpenCode')
    expect(sentence).toContain('Harnspace cannot remove a copy for one agent and keep it for another')
    expect(wrapper.get('[data-testid="remove-confirm"]').text()).toBe('Remove anyway')
  })

  it('names a potential reader but keeps the confirm as Remove', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewRemove.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: removePlan({
          agentId: 'codex',
          sourceId: 'skills-native',
          targetPath: '/fixture/.agents/skills/deploy',
          otherReaders: [{ agentId: 'opencode', sourceId: 'skills-compat-agents', availability: 'potential' }],
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    const sentence = wrapper.get('[data-testid="remove-readers"]').text()
    expect(sentence).toContain('OpenCode would read this folder once it is set up')
    expect(sentence).toContain('but nothing is installed for it now')
    expect(wrapper.get('[data-testid="remove-confirm"]').text()).toBe('Remove')
  })

  it('says another tool or a person created a Detected Installation', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewRemove.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: removePlan({
          targetStatus: 'detected',
          origin: undefined,
          targetPath: '/fixture/.agents/skills/deploy',
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    expect(wrapper.get('[data-testid="remove-created-by"]').text()).toBe(
      'Created by another tool or a person — not Harnspace.',
    )
  })

  it('draws 200 paths and counts the rest, while the count stays the true one', async () => {
    const files = Array.from({ length: 205 }, (_, index) => mergeEntry(`file-${index}.md`))
    const bridge = bridgeNow()
    bridge.writes.previewRemove.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: removePlan({
          entries: [{ path: '', type: 'dir', mode: 0o755, action: 'delete' }, ...files],
          fileCount: 205,
          totalBytes: 8200,
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    expect(wrapper.get('[data-testid="remove-paths-count"]').text()).toBe('205 paths will be deleted')
    expect(wrapper.findAll('[data-testid="remove-path"]')).toHaveLength(200)
    expect(wrapper.get('[data-testid="remove-paths-more"]').text()).toBe('and 5 more')
  })

  it('runs the journal’s own remove steps and says where the backup is', async () => {
    const bridge = bridgeNow()
    const write = deferred<unknown>()
    bridge.writes.execute.mockReturnValueOnce(write.promise)
    const { wrapper, store } = await mountSkills()

    await openRemove(wrapper)
    await wrapper.get('[data-testid="remove-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="write-sheet-running"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="write-step"]').map((step) => step.text())).toEqual([
      'Backing up',
      'Moving aside',
      'Verifying',
    ])

    expect(store.ingestWriteProgress({ planId: 'plan_1', operation: 'remove', state: 'swapped' })).toBe(true)
    await flushPromises()

    const current = wrapper.get('[data-testid="write-step"][data-current="true"]')
    expect(current.attributes('data-step')).toBe('swapped')
    expect(current.text()).toContain('Moving aside')

    write.resolve({ ok: true, data: { status: 'committed', pruned: 0 } })
    await flushPromises()

    expect(wrapper.get('[data-testid="remove-committed"]').text()).toContain(
      'deploy is no longer installed for Claude Code.',
    )
    expect(wrapper.get('[data-testid="write-sheet"]').text()).toContain('Settings → Backups')

    expect(store.ingest(appState(scanOf({ generation: 2 }), 2))).toBe(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(false)
  })

  it('blocks every dismissal while the remove is running', async () => {
    const bridge = bridgeNow()
    const write = deferred<unknown>()
    bridge.writes.execute.mockReturnValueOnce(write.promise)
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)
    await wrapper.get('[data-testid="remove-confirm"]').trigger('click')
    await flushPromises()

    await wrapper.get('[data-testid="write-sheet-panel"]').trigger('keydown', { key: 'Escape' })
    await wrapper.get('[data-testid="write-scrim"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="write-sheet"]').exists()).toBe(true)

    write.resolve({ ok: true, data: { status: 'committed', pruned: 0 } })
    await flushPromises()
  })

  it('reopens a stale preview from the same Installation, never a picker', async () => {
    const bridge = bridgeNow()
    bridge.writes.execute.mockResolvedValueOnce({ ok: false, error: { code: 'plan-stale' } })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)
    await wrapper.get('[data-testid="remove-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="remove-expired"]').text()).toContain('nothing was deleted')
    expect(wrapper.get('[data-testid="write-sheet"]').text()).toContain('reads the same Installation')

    await wrapper.get('[data-testid="remove-preview-again"]').trigger('click')
    await flushPromises()

    expect(bridge.writes.previewRemove).toHaveBeenCalledTimes(2)
    expect(bridge.writes.previewRemove).toHaveBeenLastCalledWith({
      agentId: 'claude-code',
      sourceId: 'skills-native',
      resourceName: 'deploy',
    })
  })

  it('gives a blocked remove no destructive button, only Cancel and Reveal', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewRemove.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: removePlan({
          entries: [],
          fileCount: 0,
          totalBytes: 0,
          targetStatus: 'absent',
          conflicts: [{ code: 'target-absent', message: 'the target is gone' }],
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    expect(wrapper.find('[data-testid="remove-confirm"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="remove-paths"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="remove-blocked"]').text()).toContain('The target folder is gone.')

    await wrapper.get('[data-testid="remove-reveal"]').trigger('click')
    await flushPromises()

    expect(bridge.system.reveal).toHaveBeenCalledWith({
      kind: 'source',
      agentId: 'claude-code',
      sourceId: 'skills-native',
    })
    expect(bridge.writes.execute).not.toHaveBeenCalled()
  })

  it('previews and confirms a flat-file Installation as that one file', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewRemove.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: removePlan({
          targetPath: '/fixture/.claude/skills/deploy.md',
          entries: [mergeEntry('', 120)],
          fileCount: 1,
          totalBytes: 120,
        }),
      },
    })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    expect(wrapper.get('[data-testid="remove-target-path"]').text()).toBe('~/.claude/skills/deploy.md')
    expect(wrapper.get('[data-testid="remove-paths-count"]').text()).toBe('1 path will be deleted')
    expect(wrapper.findAll('[data-testid="remove-path"]').map((path) => path.text())).toEqual([
      '~/.claude/skills/deploy.md',
    ])
    expect(wrapper.find('[data-testid="remove-confirm"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="remove-blocked"]').exists()).toBe(false)

    await wrapper.get('[data-testid="remove-confirm"]').trigger('click')
    await flushPromises()
    expect(bridge.writes.execute).toHaveBeenCalledTimes(1)
  })

  it('names the failing remove step and offers its backup', async () => {
    const bridge = bridgeNow()
    bridge.writes.execute.mockResolvedValueOnce({
      ok: true,
      data: { status: 'failed', journalId: 'jrn_1', step: 'swap', backupId: 'bkp_1' },
    })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)
    await wrapper.get('[data-testid="remove-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="write-sheet-title"]').text()).toBe('The remove did not finish')
    expect(wrapper.get('[data-testid="remove-failed"]').text()).toContain('Moving aside')
    await wrapper.get('[data-testid="remove-reveal-backup"]').trigger('click')
    await flushPromises()
    expect(bridge.system.reveal).toHaveBeenCalledWith({ kind: 'backup', backupId: 'bkp_1' })
  })

  it('says the Installation is gone rather than promising a picker', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewRemove.mockResolvedValueOnce({ ok: false, error: { code: 'not-found' } })
    const { wrapper } = await mountSkills()

    await openRemove(wrapper)

    expect(wrapper.get('[data-testid="remove-refused"]').text()).toContain('gone from the last scan')
    expect(wrapper.get('[data-testid="remove-refused"]').text()).not.toContain('pick a folder')
  })

  it('hides Remove for a read-only agent’s Installation', async () => {
    const state = appState(
      scanOf({
        installations: [
          installation({
            agentId: 'cursor',
            sourceId: 'skills-native',
            resourcePath: '~/.cursor/skills/deploy',
            resolvedPath: '/fixture/.cursor/skills/deploy',
            status: 'detected',
            managed: undefined,
          }),
        ],
        resources: [
          resource({
            agentId: 'cursor',
            sourceId: 'skills-native',
            path: '~/.cursor/skills/deploy',
            files: [{ path: '~/.cursor/skills/deploy/SKILL.md', size: 320 }],
          }),
        ],
      }),
    )
    const { wrapper } = await mountSkills(state)

    await openActions(wrapper)

    expect(wrapper.find('[data-testid="installation-remove"]').exists()).toBe(false)
  })
})
