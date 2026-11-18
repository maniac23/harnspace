import { describe, expect, it, vi } from 'vitest'

import { createBridge, type BridgeTransport } from '../../src/preload/bridge'
import { channelContracts } from '../../src/shared/ipc/channels'
import { IPC_CHANNELS } from '../../src/shared/ipc/names'
import type { AppState } from '../../src/shared/ipc/state'

const state: AppState = {
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: ['codex'] },
  scan: null,
}

const transport = (): BridgeTransport & { readonly listeners: Map<string, (payload: AppState) => void> } => {
  const listeners = new Map<string, (payload: AppState) => void>()
  return {
    listeners,
    invoke: vi.fn(async () => ({ ok: true as const, data: null })),
    on: vi.fn((channel: string, listener: (payload: AppState) => void) => {
      listeners.set(channel, listener)
    }),
  }
}

const groupsOf = (names: readonly string[]): string[] =>
  [...new Set(names.map((name) => name.split(':')[0] ?? name))].sort()

describe('the exposed bridge', () => {
  it('exposes exactly the registry’s groups, and nothing else', () => {
    const bridge = createBridge(transport())

    const groups = Object.keys(bridge)
      .filter((key) => !key.startsWith('on'))
      .sort()

    expect(groups).toEqual(groupsOf(Object.keys(channelContracts)))
    for (const group of groups) expect(Object.isFrozen(bridge[group as keyof typeof bridge])).toBe(true)
    expect(Object.isFrozen(bridge)).toBe(true)
  })

  it('forwards a setting to its channel and returns the transport’s answer unchanged', async () => {
    const fake = transport()
    const bridge = createBridge(fake)

    await expect(bridge.settings.set({ theme: 'dark' })).resolves.toEqual({ ok: true, data: null })
    expect(fake.invoke).toHaveBeenCalledWith(IPC_CHANNELS.settingsSet, { theme: 'dark' })
  })

  it('registers one state subscription at creation and fans it out to every listener', () => {
    const fake = transport()
    const bridge = createBridge(fake)
    const first = vi.fn()
    const second = vi.fn()

    bridge.onStateChanged(first)
    bridge.onStateChanged(second)
    fake.listeners.get(IPC_CHANNELS.stateChanged)?.(state)

    expect(fake.on).toHaveBeenCalledTimes(1)
    expect(first).toHaveBeenCalledWith(state)
    expect(second).toHaveBeenCalledWith(state)
  })

  it('stops calling a listener once it unsubscribes', () => {
    const fake = transport()
    const bridge = createBridge(fake)
    const listener = vi.fn()

    const unsubscribe = bridge.onStateChanged(listener)
    unsubscribe()
    fake.listeners.get(IPC_CHANNELS.stateChanged)?.(state)

    expect(listener).not.toHaveBeenCalled()
  })
})
