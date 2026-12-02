import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

import WriteSheet from '../../src/renderer/src/components/WriteSheet/WriteSheet.vue'
import type { WriteSheetState } from '../../src/renderer/src/composables/useWriteFlow'
import { useAppStateStore } from '../../src/renderer/src/stores/app-state'
import type { AppState } from '../../src/shared/ipc/state'
import type { WritePlan } from '../../src/shared/write'
import { appState } from './scan-fixtures'

/**
 * The first mount harness for `WriteSheet.vue`: the sheet alone, with the
 * pushed state it reads, so a test can name one plan fact and assert the copy
 * and category lists that follow. Tickets that add a sheet case extend this
 * helper rather than mounting the component their own way (#114's ownership
 * table).
 */

export const writeSheetState = (overrides: Partial<AppState> = {}): AppState => ({
  ...appState(null),
  ...overrides,
})

export const installPlan = (overrides: Partial<WritePlan> = {}): WritePlan => ({
  kind: 'install',
  agentId: 'claude-code',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '/fixture/.claude/skills/deploy',
  sourcePath: '/fixture/src/deploy',
  entries: [],
  fileCount: 2,
  totalBytes: 400,
  targetStatus: 'absent',
  otherReaders: [],
  conflicts: [],
  warnings: [],
  expectedSourceHash: 'sha256:written',
  ...overrides,
})

export const removePlan = (overrides: Partial<WritePlan> = {}): WritePlan => ({
  kind: 'remove',
  agentId: 'claude-code',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '/fixture/.claude/skills/deploy',
  entries: [],
  fileCount: 2,
  totalBytes: 400,
  targetStatus: 'managed',
  otherReaders: [],
  conflicts: [],
  warnings: [],
  expectedTargetHash: 'sha256:target',
  backupId: 'bkp_1',
  ...overrides,
})

export const restorePlan = (overrides: Partial<WritePlan> = {}): WritePlan => ({
  kind: 'restore',
  agentId: 'opencode',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '/fixture/.config/opencode/skills/deploy',
  sourcePath: '/fixture/backups/bkp_1/files',
  entries: [],
  fileCount: 2,
  totalBytes: 400,
  targetStatus: 'managed',
  otherReaders: [],
  conflicts: [],
  warnings: [],
  expectedSourceHash: 'sha256:backup',
  expectedTargetHash: 'sha256:target',
  backupId: 'bkp_1',
  restore: {
    writesTarget: true,
    outcome: 'managed',
    createdPaths: [],
    replacedPaths: [],
    deletedPaths: [],
    unchangedPaths: ['SKILL.md', 'reference.md'],
    targetBytes: 9000,
  },
  ...overrides,
})

export const mountWriteSheet = (
  sheet: WriteSheetState,
  state: AppState = writeSheetState(),
  options: { attachTo?: HTMLElement } = {},
): { wrapper: VueWrapper; store: ReturnType<typeof useAppStateStore> } => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useAppStateStore()
  store.ingest(state)

  const wrapper = mount(WriteSheet, {
    props: { sheet },
    global: { plugins: [pinia] },
    ...(options.attachTo === undefined ? {} : { attachTo: options.attachTo }),
  })

  return { wrapper, store }
}
