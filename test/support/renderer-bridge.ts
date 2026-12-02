import { vi } from 'vitest'

import type { WritePlan } from '../../src/shared/write'

/**
 * The renderer's bridge as the install and palette tests drive it: the channels
 * those screens call, including `scan.start` for the shell's palette. The plan is
 * the ordinary install preview; a test names the one field its scenario changes.
 */
export const installPlan = (overrides: Partial<WritePlan> = {}): WritePlan => ({
  kind: 'install',
  agentId: 'opencode',
  sourceId: 'skills-native',
  resourceName: 'deploy',
  targetPath: '/fixture/.config/opencode/skills/deploy',
  sourcePath: '/fixture/.origins/deploy',
  entries: [],
  fileCount: 2,
  totalBytes: 2048,
  targetStatus: 'absent',
  otherReaders: [],
  conflicts: [],
  warnings: [],
  expectedSourceHash: 'sha256:source',
  origin: { kind: 'local-path', path: '~/.origins/deploy' },
  ...overrides,
})

export interface RendererBridgeStub {
  readonly writes: {
    readonly previewInstall: ReturnType<typeof vi.fn>
    readonly execute: ReturnType<typeof vi.fn>
  }
  readonly system: { readonly reveal: ReturnType<typeof vi.fn> }
  readonly scan: { readonly start: ReturnType<typeof vi.fn> }
}

export const rendererBridge = (): RendererBridgeStub =>
  (globalThis as unknown as { harnspace: RendererBridgeStub }).harnspace

export const stubRendererBridge = (): RendererBridgeStub => {
  const bridge: RendererBridgeStub = {
    writes: {
      previewInstall: vi.fn(async () => ({
        ok: true,
        data: { kind: 'planned', planId: 'plan_1', plan: installPlan() },
      })),
      execute: vi.fn(async () => ({ ok: true, data: { status: 'committed', pruned: 0 } })),
    },
    system: { reveal: vi.fn(async () => ({ ok: true, data: null })) },
    scan: { start: vi.fn(async () => ({ ok: true, data: null })) },
  }
  vi.stubGlobal('harnspace', bridge)
  return bridge
}
