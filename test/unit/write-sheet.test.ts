// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'

import type { AppState } from '../../src/shared/ipc/state'
import type { RestoreDetail, WritePlan } from '../../src/shared/write'
import type { WriteSheetState } from '../../src/renderer/src/composables/useWriteFlow'
import { installation, scanOf } from '../support/scan-fixtures'
import { mountWriteSheet, restorePlan, writeSheetState } from '../support/write-sheet'

/**
 * The restore sheet's plan-derived copy: four category lists, each capped with
 * its true count, the absent-target notice, the readers sentence, and a
 * committed outcome that never claims more than the plan writes.
 */

const detail = (overrides: Partial<RestoreDetail> = {}): RestoreDetail => ({
  writesTarget: true,
  outcome: 'managed',
  createdPaths: [],
  replacedPaths: [],
  deletedPaths: [],
  unchangedPaths: [],
  targetBytes: 9000,
  ...overrides,
})

const preview = (plan: WritePlan): WriteSheetState => ({
  kind: 'preview',
  request: { operation: 'restore', backupId: 'bkp_1' },
  planId: 'plan_1',
  plan,
})

const committed = (plan: WritePlan): WriteSheetState => ({
  kind: 'committed',
  request: { operation: 'restore', backupId: 'bkp_1' },
  plan,
  scanGeneration: 1,
  pruned: 0,
})

const mounted: ReturnType<typeof mountWriteSheet>['wrapper'][] = []

const mountSheet = (sheet: WriteSheetState, state?: AppState): ReturnType<typeof mountWriteSheet>['wrapper'] => {
  const { wrapper } = mountWriteSheet(sheet, state)
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
})

describe('the restore preview', () => {
  it('lists create, replace, delete and unchanged paths with true counts', () => {
    const wrapper = mountSheet(
      preview(
        restorePlan({
          restore: detail({
            createdPaths: ['SKILL.md', 'scripts/run.sh'],
            replacedPaths: ['reference.md'],
            deletedPaths: ['notes.local.md', 'old/'],
            unchangedPaths: ['LICENSE', 'scripts'],
          }),
        }),
      ),
    )

    expect(wrapper.get('[data-testid="restore-create-count"]').classes()).toContain('ds-tabular')
    expect(wrapper.get('[data-testid="restore-create-block"]').classes()).toContain('border-l-status-drifted')
    expect(wrapper.get('[data-testid="restore-create-count"]').text()).toBe('2 paths')
    expect(wrapper.findAll('[data-testid="restore-create-path"]').map((path) => path.text())).toEqual([
      'SKILL.md',
      'scripts/run.sh',
    ])
    expect(wrapper.get('[data-testid="restore-replace-count"]').text()).toBe('1 path')
    expect(wrapper.findAll('[data-testid="restore-replace-path"]').map((path) => path.text())).toEqual(['reference.md'])
    expect(wrapper.get('[data-testid="restore-delete-count"]').text()).toBe('2 paths')
    expect(wrapper.findAll('[data-testid="restore-delete-path"]').map((path) => path.text())).toEqual([
      'notes.local.md',
      'old/',
    ])
    expect(wrapper.get('[data-testid="restore-unchanged-count"]').text()).toBe('2 paths')
    expect(wrapper.findAll('[data-testid="restore-unchanged-path"]').map((path) => path.text())).toEqual([
      'LICENSE',
      'scripts',
    ])
  })

  it('lists a healthy unchanged tree as rewritten paths too', () => {
    const wrapper = mountSheet(
      preview(restorePlan({ restore: detail({ unchangedPaths: ['SKILL.md', 'reference.md'] }) })),
    )

    expect(wrapper.get('[data-testid="restore-unchanged-count"]').text()).toBe('2 paths')
    expect(wrapper.get('[data-testid="restore-unchanged-block"]').classes()).toContain('border-l-border-strong')
    expect(wrapper.get('[data-testid="restore-unchanged-block"]').classes()).not.toContain('border-l-status-drifted')
    expect(wrapper.findAll('[data-testid="restore-unchanged-path"]').map((path) => path.text())).toEqual([
      'SKILL.md',
      'reference.md',
    ])
    expect(wrapper.find('[data-testid="restore-create-block"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="restore-replace-block"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="restore-delete-block"]').exists()).toBe(false)
  })

  it('caps each category at the path list cap and keeps the true count', () => {
    const created = Array.from({ length: 205 }, (_, index) => `file-${index}.md`)
    const wrapper = mountSheet(preview(restorePlan({ restore: detail({ createdPaths: created }) })))

    expect(wrapper.get('[data-testid="restore-create-count"]').text()).toBe('205 paths')
    expect(wrapper.findAll('[data-testid="restore-create-path"]')).toHaveLength(200)
    expect(wrapper.get('[data-testid="restore-create-more"]').text()).toBe('and 5 more')
  })

  it('names a delete-only restore’s paths and keeps the absent-target notice', () => {
    const wrapper = mountSheet(
      preview(
        restorePlan({
          restore: detail({
            writesTarget: false,
            outcome: 'removed',
            deletedPaths: ['SKILL.md', 'reference.md'],
          }),
        }),
      ),
    )

    expect(wrapper.get('[data-testid="restore-absent-target"]').text()).toContain(
      'restoring it removes what is there now',
    )
    expect(wrapper.get('[data-testid="restore-delete-count"]').text()).toBe('2 paths')
    expect(wrapper.findAll('[data-testid="restore-delete-path"]').map((path) => path.text())).toEqual([
      'SKILL.md',
      'reference.md',
    ])
    expect(wrapper.find('[data-testid="restore-create-block"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="restore-unchanged-block"]').exists()).toBe(false)
  })

  it('shows the readers sentence on both preview and committed restore', () => {
    const plan = restorePlan({
      otherReaders: [
        { agentId: 'claude-code', sourceId: 'skills-native', availability: 'available' },
        { agentId: 'codex', sourceId: 'skills-native', availability: 'potential' },
      ],
    })

    const previewWrapper = mountSheet(preview(plan))
    const readers = previewWrapper.get('[data-testid="restore-readers"]').text()
    expect(readers).toContain('Claude Code also reads this folder')
    expect(readers).toContain('the restored skill will show up for it')
    expect(readers).toContain('Codex would read this folder once it is set up')

    const committedWrapper = mountSheet(committed(plan))
    expect(committedWrapper.get('[data-testid="restore-committed-readers"]').text()).toBe(readers)
  })
})

describe('the committed restore', () => {
  it('says Managed when the plan outcome is managed', () => {
    const wrapper = mountSheet(committed(restorePlan({ restore: detail() })))

    expect(wrapper.get('[data-testid="write-sheet-title"]').text()).toBe('Restored as Managed')
    expect(wrapper.get('[data-testid="restore-committed"]').text()).toBe('deploy is Managed for OpenCode again.')
  })

  it('says Detected when the plan outcome is detected', () => {
    const wrapper = mountSheet(committed(restorePlan({ restore: detail({ outcome: 'detected' }) })))

    expect(wrapper.get('[data-testid="write-sheet-title"]').text()).toBe('Restored as Detected')
    expect(wrapper.get('[data-testid="restore-committed"]').text()).toContain('deploy is Detected for OpenCode')
    expect(wrapper.get('[data-testid="restore-committed"]').text()).not.toContain('Managed')
  })

  it('says the Installation was removed for a before-phase absent target', () => {
    const wrapper = mountSheet(
      committed(
        restorePlan({
          restore: detail({ writesTarget: false, outcome: 'removed' }),
        }),
      ),
    )

    expect(wrapper.get('[data-testid="write-sheet-title"]').text()).toBe('Restored the previous absent state')
    expect(wrapper.get('[data-testid="restore-committed"]').text()).toBe(
      'The deploy Installation was removed for OpenCode.',
    )
  })

  it('stays open with a persistent failed-refresh line and Rescan', () => {
    const wrapper = mountSheet(
      committed(restorePlan()),
      writeSheetState({
        lastScanOutcome: { kind: 'failed', generation: 2, code: 'scan-failed' },
      }),
    )

    expect(wrapper.get('[data-testid="committed-refresh-failed"]').text()).toContain(
      'Write committed; the inventory refresh failed.',
    )
    expect(wrapper.get('[data-testid="committed-rescan"]').text()).toBe('Rescan')
    expect(wrapper.find('[data-testid="restore-done"]').exists()).toBe(true)
  })

  it('keeps the plan’s claim but names the status the newer successful scan found', () => {
    const scan = scanOf({
      generation: 2,
      installations: [installation({ agentId: 'opencode', status: 'broken' })],
    })
    const wrapper = mountSheet(
      committed(restorePlan()),
      writeSheetState({ scan, lastScanOutcome: { kind: 'ok', generation: 2 } }),
    )

    expect(wrapper.get('[data-testid="write-sheet-title"]').text()).toBe('Restored as Managed')
    expect(wrapper.get('[data-testid="committed-scan-disagrees"]').text()).toContain('found this Installation Broken')
    expect(wrapper.find('[data-testid="committed-rescan"]').exists()).toBe(false)
  })
})
