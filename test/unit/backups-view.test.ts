// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { opencodeDescriptor } from '../../src/main/adapters/opencode/descriptor'
import type { BackupSummary } from '../../src/shared/backups'
import type { AppState } from '../../src/shared/ipc/state'
import type { PlanEntry, WritePlan } from '../../src/shared/write'
import App from '../../src/renderer/src/App.vue'
import { routes } from '../../src/renderer/src/router'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'

/**
 * `Settings → Backups` against the renderer store: the list states what each
 * backup was, an unusable manifest is still listed, delete is confirmed and
 * permanent, and a restore previews through the same sheet as an install with
 * its recreated and drifted paths named.
 */

const adapters = [claudeCodeDescriptor, codexDescriptor, opencodeDescriptor]

const backup = (overrides: Partial<BackupSummary> = {}): BackupSummary => ({
  id: 'bkp_1',
  usable: true,
  createdAt: '2026-11-23T09:41:00.000Z',
  operation: 'remove',
  agentId: 'opencode',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '.config/opencode/skills/deploy',
  targetExisted: true,
  phase: 'before',
  layout: 'tree',
  status: 'managed',
  fileCount: 7,
  totalBytes: 18422,
  ...overrides,
})

const appState = (backups: readonly BackupSummary[], revision = 1): AppState => ({
  revision,
  appVersion: '0.0.0',
  setupCompleted: true,
  settings: { theme: 'system', agentSelection: ['claude-code', 'codex', 'opencode'] },
  availability: [],
  adapters,
  scan: null,
  lastScanOutcome: null,
  backups,
  backupsPruned: 0,
  recoveries: [],
})

const fileEntry = (path: string, size = 40): PlanEntry => ({
  path,
  type: 'file',
  mode: 0o644,
  size,
  hash: `sha256:${path}`,
  action: 'replace',
})

const restorePlan = (overrides: Partial<WritePlan> = {}): WritePlan => ({
  kind: 'restore',
  agentId: 'opencode',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '/fixture/.config/opencode/skills/deploy',
  sourcePath: '/fixture/backups/bkp_1/files',
  entries: [fileEntry('SKILL.md', 320), fileEntry('reference.md', 80)],
  fileCount: 2,
  totalBytes: 400,
  targetStatus: 'drifted',
  otherReaders: [],
  conflicts: [],
  warnings: [
    { code: 'restore-recreates-path', message: 'the restore recreates SKILL.md' },
    { code: 'restore-recreates-path', message: 'the restore recreates scripts/run.sh' },
    { code: 'restore-file-drifted', message: 'the restore replaces reference.md' },
  ],
  expectedSourceHash: 'sha256:backup',
  expectedTargetHash: 'sha256:target',
  backupId: 'bkp_1',
  restore: {
    writesTarget: true,
    outcome: 'managed',
    createdPaths: ['SKILL.md', 'scripts/run.sh'],
    replacedPaths: ['reference.md'],
    deletedPaths: [],
    unchangedPaths: ['LICENSE'],
    targetBytes: 9000,
  },
  ...overrides,
})

interface BridgeStub {
  readonly writes: {
    readonly previewRestore: ReturnType<typeof vi.fn>
    readonly execute: ReturnType<typeof vi.fn>
  }
  readonly backups: { readonly delete: ReturnType<typeof vi.fn> }
  readonly system: { readonly reveal: ReturnType<typeof vi.fn> }
}

const bridgeNow = (): BridgeStub => (globalThis as unknown as { harnspace: BridgeStub }).harnspace

const stubBridge = (): BridgeStub => {
  const bridge: BridgeStub = {
    writes: {
      previewRestore: vi.fn(async () => ({
        ok: true,
        data: { kind: 'planned', planId: 'plan_1', plan: restorePlan() },
      })),
      execute: vi.fn(async () => ({ ok: true, data: { status: 'committed', pruned: 1 } })),
    },
    backups: { delete: vi.fn(async () => ({ ok: true, data: null })) },
    system: { reveal: vi.fn(async () => ({ ok: true, data: null })) },
  }
  vi.stubGlobal('harnspace', bridge)
  return bridge
}

const mounted: VueWrapper[] = []

const mountBackups = async (
  state = appState([backup()]),
): Promise<{
  wrapper: VueWrapper
  store: ReturnType<typeof useAppStateStore>
  router: Router
}> => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useAppStateStore()
  expect(store.ingest(state)).toBe(true)

  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push('/settings/backups')
  await router.isReady()

  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, store, router }
}

beforeEach(() => {
  stubBridge()
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('the Backups screen', () => {
  it('states operation, resource, agent, time and size for each backup', async () => {
    const { wrapper } = await mountBackups()

    const row = wrapper.get('[data-testid="backup-row"]')
    expect(row.attributes('data-usable')).toBe('true')
    expect(row.get('[data-testid="backup-usable"]').text()).toBe('Manifest readable')
    expect(row.get('[data-testid="backup-operation"]').text()).toBe('Remove deploy')
    expect(row.get('[data-testid="backup-agent"]').text()).toBe('OpenCode')
    expect(row.get('[data-testid="backup-time"]').text()).toContain('23 Nov 2026')
    expect(row.get('[data-testid="backup-time"]').text()).toContain('09:41')
    expect(row.get('[data-testid="backup-size"]').text()).toBe('18 KB')
    expect(row.get('[data-testid="backup-files"]').text()).toBe('7 files')
    expect(row.get('[data-testid="backup-status"]').text()).toBe('was Managed')
    expect(wrapper.get('[data-testid="backups-count"]').text()).toBe('1 backup')
  })

  it('insets the divided list without restating side padding at the call site', async () => {
    const { wrapper } = await mountBackups()

    const list = wrapper.get('.divide-y')
    expect(list.classes()).toContain('divide-border')
    expect(list.classes()).not.toContain('px-5')
    expect(list.element.parentElement?.classList.contains('px-5')).toBe(true)
    expect(list.element.parentElement?.classList.contains('p-5')).toBe(false)
  })

  it('names retention as prunable backups with safety exemptions', async () => {
    const { wrapper } = await mountBackups()

    expect(wrapper.get('[data-testid="backups-retention"]').text()).toContain(
      'up to 20 prunable backups; safety exemptions apply',
    )
    expect(wrapper.text()).toContain('Never pruned')
    expect(wrapper.text()).not.toContain('the newest 20 are kept')
  })

  it('lists an unusable manifest rather than hiding it, with only Reveal and Delete', async () => {
    const { wrapper } = await mountBackups(appState([{ id: 'bkp_BROKEN', usable: false }]))

    const row = wrapper.get('[data-testid="backup-row"]')
    expect(row.attributes('data-usable')).toBe('false')
    expect(row.get('[data-testid="backup-operation"]').text()).toBe('Unreadable backup')
    expect(row.get('[data-testid="backup-unusable"]').text()).toBe('Manifest unreadable')
    expect(row.get('[data-testid="backup-unusable-note"]').text()).toContain('cannot be restored')
    expect(wrapper.find('[data-testid="backup-restore-bkp_BROKEN"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="backup-reveal-bkp_BROKEN"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="backup-delete-bkp_BROKEN"]').exists()).toBe(true)
  })

  it('keeps retention’s pruned count visible after the write sheet closes', async () => {
    const { wrapper } = await mountBackups({ ...appState([backup()]), backupsPruned: 2 })

    expect(wrapper.get('[data-testid="backups-pruned"]').text()).toContain('2 older backups were pruned')
  })

  it('shows an empty state before the first write', async () => {
    const { wrapper } = await mountBackups(appState([]))

    expect(wrapper.get('[data-testid="backups-empty"]').text()).toContain('No backups yet')
    expect(wrapper.find('[data-testid="backup-row"]').exists()).toBe(false)
  })

  it('asks for confirmation before deleting, and cancelling changes nothing', async () => {
    const { wrapper } = await mountBackups()

    expect(wrapper.get('[data-testid="backup-delete-bkp_1"]').attributes('data-variant')).toBe('destructive')

    await wrapper.get('[data-testid="backup-delete-bkp_1"]').trigger('click')
    expect(wrapper.get('[data-testid="backup-delete-confirm"]').text()).toContain('cannot be undone')

    await wrapper.get('[data-testid="backup-delete-cancel"]').trigger('click')
    expect(wrapper.find('[data-testid="backup-delete-confirm"]').exists()).toBe(false)
    expect(bridgeNow().backups.delete).not.toHaveBeenCalled()
  })

  it('deletes permanently and reports a refusal', async () => {
    const bridge = bridgeNow()
    const { wrapper } = await mountBackups()

    await wrapper.get('[data-testid="backup-delete-bkp_1"]').trigger('click')
    await wrapper.get('[data-testid="backup-delete-permanent"]').trigger('click')
    await flushPromises()

    expect(bridge.backups.delete).toHaveBeenCalledWith({ backupId: 'bkp_1' })
    expect(wrapper.find('[data-testid="backup-delete-confirm"]').exists()).toBe(false)

    bridge.backups.delete.mockResolvedValueOnce({ ok: false, error: { code: 'not-found' } })
    await wrapper.get('[data-testid="backup-delete-bkp_1"]').trigger('click')
    await wrapper.get('[data-testid="backup-delete-permanent"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="backup-delete-error"]').text()).toContain('already gone')
  })

  it('names every row action for the backup it acts on', async () => {
    const { wrapper } = await mountBackups(
      appState([
        backup(),
        backup({ id: 'bkp_2', operation: 'install', resourceName: 'review', agentId: 'claude-code' }),
      ]),
    )

    expect(wrapper.get('[data-testid="backup-restore-bkp_1"]').attributes('aria-label')).toBe(
      'Restore backup of deploy (Remove)',
    )
    expect(wrapper.get('[data-testid="backup-reveal-bkp_1"]').attributes('aria-label')).toBe(
      'Reveal backup of deploy (Remove)',
    )
    expect(wrapper.get('[data-testid="backup-delete-bkp_1"]').attributes('aria-label')).toBe(
      'Delete backup of deploy (Remove)',
    )
    expect(wrapper.get('[data-testid="backup-restore-bkp_2"]').attributes('aria-label')).toBe(
      'Restore backup of review (Install)',
    )
  })

  it('moves focus into a delete confirmation and back out again', async () => {
    const { wrapper } = await mountBackups()

    await wrapper.get('[data-testid="backup-delete-bkp_1"]').trigger('click')
    await flushPromises()
    expect(document.activeElement?.getAttribute('data-testid')).toBe('backup-delete-confirm')
    expect(document.activeElement?.textContent).toContain('Delete the backup of deploy (Remove) permanently')
    expect(wrapper.get('[data-testid="backup-delete-cancel"]').attributes('aria-label')).toBe(
      'Cancel deleting backup of deploy (Remove)',
    )
    expect(wrapper.get('[data-testid="backup-delete-permanent"]').attributes('aria-label')).toBe(
      'Delete permanently: backup of deploy (Remove)',
    )

    await wrapper.get('[data-testid="backup-delete-cancel"]').trigger('click')
    await flushPromises()
    expect(document.activeElement?.getAttribute('data-testid')).toBe('backup-delete-bkp_1')
  })

  it('returns focus to the page after a backup is deleted', async () => {
    const { wrapper } = await mountBackups()

    await wrapper.get('[data-testid="backup-delete-bkp_1"]').trigger('click')
    await wrapper.get('[data-testid="backup-delete-permanent"]').trigger('click')
    await flushPromises()

    expect(document.activeElement?.getAttribute('data-testid')).toBe('backups')
  })

  it('previews a restore with its changed paths in the same sheet', async () => {
    const { wrapper } = await mountBackups()
    bridgeNow().writes.previewRestore.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: restorePlan({
          otherReaders: [
            { agentId: 'claude-code', sourceId: 'skills-native', availability: 'available' },
            { agentId: 'codex', sourceId: 'skills-native', availability: 'potential' },
          ],
        }),
      },
    })

    await wrapper.get('[data-testid="backup-restore-bkp_1"]').trigger('click')
    await flushPromises()

    expect(bridgeNow().writes.previewRestore).toHaveBeenCalledWith({ backupId: 'bkp_1' })
    expect(wrapper.get('[data-testid="write-sheet-title"]').text()).toBe('Restore backup')
    expect(wrapper.get('[data-testid="restore-target-path"]').text()).toBe('~/.config/opencode/skills/deploy')
    expect(wrapper.get('[data-testid="restore-target-status"]').text()).toContain('Drifted')
    expect(wrapper.findAll('[data-testid="restore-create-path"]').map((path) => path.text())).toEqual([
      'SKILL.md',
      'scripts/run.sh',
    ])
    expect(wrapper.findAll('[data-testid="restore-replace-path"]').map((path) => path.text())).toEqual(['reference.md'])
    expect(wrapper.findAll('[data-testid="restore-unchanged-path"]').map((path) => path.text())).toEqual(['LICENSE'])
    const readers = wrapper.get('[data-testid="restore-readers"]').text()
    expect(readers).toContain('Claude Code also reads this folder')
    expect(readers).toContain('the restored skill will show up for it')
    expect(readers).toContain('Codex would read this folder once it is set up')
    expect(wrapper.get('[data-testid="restore-confirm"]').text()).toBe('Restore')

    await wrapper.get('[data-testid="restore-confirm"]').trigger('click')
    await flushPromises()

    expect(bridgeNow().writes.execute).toHaveBeenCalledWith({ planId: 'plan_1' })
    expect(wrapper.get('[data-testid="restore-committed"]').text()).toContain('Managed for OpenCode again')
    expect(wrapper.get('[data-testid="restore-committed-readers"]').text()).toBe(readers)
    expect(wrapper.get('[data-testid="restore-pruned"]').text()).toContain('1 older backup was pruned')
  })

  it('warns that a delete-only restore also deletes what a reader loads', async () => {
    const { wrapper } = await mountBackups()
    bridgeNow().writes.previewRestore.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_1',
        plan: restorePlan({
          restore: {
            writesTarget: false,
            outcome: 'removed',
            createdPaths: [],
            replacedPaths: [],
            deletedPaths: ['SKILL.md'],
            unchangedPaths: [],
            targetBytes: 0,
          },
          otherReaders: [
            { agentId: 'claude-code', sourceId: 'skills-native', availability: 'available' },
            { agentId: 'codex', sourceId: 'skills-native', availability: 'potential' },
          ],
        }),
      },
    })

    await wrapper.get('[data-testid="backup-restore-bkp_1"]').trigger('click')
    await flushPromises()

    const readers = wrapper.get('[data-testid="restore-readers"]').text()
    expect(readers).toContain('Claude Code also reads this folder')
    expect(readers).toContain('Restoring this backup deletes the files it loads as well')
    expect(readers).toContain('Codex would read this folder once it is set up')
    expect(readers).not.toContain('the restored skill will show up')

    await wrapper.get('[data-testid="restore-confirm"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="restore-committed-readers"]').text()).toBe(readers)
  })

  it('blocks a corrupt backup and offers Reveal, with no Restore button', async () => {
    const bridge = bridgeNow()
    bridge.writes.previewRestore.mockResolvedValueOnce({
      ok: true,
      data: {
        kind: 'planned',
        planId: 'plan_2',
        plan: restorePlan({
          entries: [],
          fileCount: 0,
          totalBytes: 0,
          conflicts: [{ code: 'backup-corrupt', message: 'the backup does not match its manifest' }],
          warnings: [],
          restore: undefined,
        }),
      },
    })
    const { wrapper } = await mountBackups()

    await wrapper.get('[data-testid="backup-restore-bkp_1"]').trigger('click')
    await flushPromises()

    expect(wrapper.get('[data-testid="restore-blocked"]').text()).toContain('does not match its manifest')
    expect(wrapper.find('[data-testid="restore-confirm"]').exists()).toBe(false)

    await wrapper.get('[data-testid="restore-reveal"]').trigger('click')
    await flushPromises()
    expect(bridge.system.reveal).toHaveBeenCalledWith({ kind: 'backup', backupId: 'bkp_1' })
  })
})
