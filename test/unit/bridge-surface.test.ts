import { describe, expect, it, vi } from 'vitest'

import { createBridge, type BridgeTransport } from '../../src/preload/bridge'
import type { Bridge } from '../../src/shared/ipc/bridge'
import { channelContracts } from '../../src/shared/ipc/channels'
import type { Result } from '../../src/shared/ipc/envelope'
import { eventChannels, invokeChannels, reportChannels, type InvokeChannel } from '../../src/shared/ipc/names'
import type { AppState } from '../../src/shared/ipc/state'

const state: AppState = {
  revision: 1,
  appVersion: '0.0.0',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: ['codex'] },
  availability: [],
  adapters: [],
  scan: null,
  lastScanOutcome: null,
  backups: [],
  backupsPruned: 0,
  recoveries: [],
}

const transport = (
  reply: Result<unknown> = { ok: true, data: null },
): BridgeTransport & {
  readonly listeners: Map<string, (payload: unknown) => void>
  readonly sent: Map<string, unknown>
} => {
  const listeners = new Map<string, (payload: unknown) => void>()
  const sent = new Map<string, unknown>()
  return {
    listeners,
    sent,
    invoke: vi.fn(async () => reply),
    send: vi.fn((channel: string, payload: unknown) => {
      sent.set(channel, payload)
    }),
    on: vi.fn((channel: string, listener: (payload: unknown) => void) => {
      listeners.set(channel, listener)
    }),
  }
}

/**
 * The name split is written here rather than imported from `derive.ts`: a test
 * that reuses the code under test cannot catch a wrong split.
 */
const splitName = (channel: string): readonly [group: string, method: string] => {
  const separator = channel.indexOf(':')
  return [channel.slice(0, separator), channel.slice(separator + 1)]
}

/**
 * One schema-valid request per channel. Annotated, so a channel added to the
 * table fails to compile here until it has a sample to send.
 */
const requests: Record<InvokeChannel, unknown> = {
  'app:state': undefined,
  'app:completeSetup': undefined,
  'app:resetIndex': undefined,
  'scan:start': undefined,
  'scan:cancel': undefined,
  'writes:previewInstall': { agentId: 'opencode' },
  'writes:previewRemove': { agentId: 'opencode', sourceId: 'skills-native', resourceName: 'deploy' },
  'writes:previewRestore': { backupId: 'bkp_1' },
  'writes:execute': { planId: 'plan_1' },
  'backups:delete': { backupId: 'bkp_1' },
  'settings:set': { theme: 'dark' },
  'system:reveal': { kind: 'source', agentId: 'claude-code', sourceId: 'skills-native' },
  'mcp:copyJson': { agentId: 'claude-code', name: 'github' },
  'diagnostics:copySnapshot': undefined,
}

type Member = (...args: unknown[]) => Promise<Result<unknown>>

/** The member the bridge should expose for one channel, reached the way a caller would. */
const memberOf = (bridge: Bridge, group: string, method: string, channel: string): Member => {
  const groups = bridge as unknown as Record<string, Record<string, Member> | undefined>
  const member = groups[group]?.[method]

  expect(member, `${channel} is missing from the bridge as ${group}.${method}`).toBeTypeOf('function')
  return member as Member
}

/** The members that are not groups: the subscriptions are composed beside the table. */
const SUBSCRIPTIONS = ['onStateChanged', 'onScanProgress', 'onWriteProgress']

describe('the exposed bridge', () => {
  it('reaches every listed channel, sends its wire name and forwards its reply', async () => {
    for (const channel of invokeChannels) {
      const [group, method] = splitName(channel)
      const reply: Result<unknown> = { ok: true, data: { answeredBy: channel } }
      const fake = transport(reply)
      const member = memberOf(createBridge(fake), group, method, channel)
      const request = requests[channel]

      expect(
        channelContracts[channel].request.safeParse(request).success,
        `${channel}'s fixture request does not parse`,
      ).toBe(true)

      const args = request === undefined ? [] : [request]
      await expect(member(...args), `${group}.${method} did not answer with the wire reply`).resolves.toEqual(reply)
      // The expected name is rebuilt from the member reached, not taken from
      // the loop constant, so a member wired to the wrong channel fails.
      expect(fake.invoke).toHaveBeenCalledWith(`${group}:${method}`, request)
    }
  })

  it('exposes no member without a channel behind it, and freezes each group and the root', () => {
    const bridge = createBridge(transport())
    const listed = new Set<string>([...invokeChannels, ...reportChannels])
    const tableGroups = new Set(invokeChannels.map((channel) => splitName(channel)[0]))

    for (const [group, value] of Object.entries(bridge)) {
      if (SUBSCRIPTIONS.includes(group)) continue

      expect(tableGroups.has(group), `${group} is not a group in the table`).toBe(true)
      expect(Object.isFrozen(value), `${group} is not frozen`).toBe(true)
      expect(typeof value, `${group} is not a group`).toBe('object')

      const members = Object.entries(value as Record<string, unknown>)
      expect(members.length, `${group} is a frozen group with no members`).toBeGreaterThan(0)

      for (const [method, member] of members) {
        expect(listed.has(`${group}:${method}`), `${group}.${method} has no channel behind it`).toBe(true)
        expect(member, `${group}.${method} is not callable`).toBeTypeOf('function')
      }
    }

    expect(Object.isFrozen(bridge)).toBe(true)
  })

  it('registers one subscription per event channel at creation and fans the state out', () => {
    const fake = transport()
    const bridge = createBridge(fake)
    const first = vi.fn()
    const second = vi.fn()

    bridge.onStateChanged(first)
    bridge.onStateChanged(second)
    fake.listeners.get(eventChannels['app:state-changed'])?.(state)

    expect(fake.on).toHaveBeenCalledTimes(3)
    expect(fake.on).toHaveBeenCalledWith('app:state-changed', expect.any(Function))
    expect(fake.on).toHaveBeenCalledWith('scan:progress', expect.any(Function))
    expect(fake.on).toHaveBeenCalledWith('writes:progress', expect.any(Function))
    expect(first).toHaveBeenCalledWith(state)
    expect(second).toHaveBeenCalledWith(state)
  })

  it('delivers scan progress on its own subscription', () => {
    const fake = transport()
    const bridge = createBridge(fake)
    const listener = vi.fn()
    const progress = { generation: 2, agentId: 'codex', sourceId: 'skills-native', index: 1, total: 3 }

    bridge.onScanProgress(listener)
    fake.listeners.get(eventChannels['scan:progress'])?.(progress)

    expect(listener).toHaveBeenCalledWith(progress)
  })

  it('delivers write progress on its own subscription', () => {
    const fake = transport()
    const bridge = createBridge(fake)
    const listener = vi.fn()
    const progress = { planId: 'plan_1', operation: 'install', state: 'backed-up' }

    bridge.onWriteProgress(listener)
    fake.listeners.get(eventChannels['writes:progress'])?.(progress)

    expect(listener).toHaveBeenCalledWith(progress)
  })

  it('sends a diagnostic report as a message and returns nothing', () => {
    const fake = transport()
    const bridge = createBridge(fake)
    const record = { kind: 'unhandled-rejection' as const, message: 'boom' }

    expect(bridge.diagnostics.report(record)).toBeUndefined()
    expect(fake.send).toHaveBeenCalledWith('diagnostics:report', record)
  })

  it('stops calling a listener once it unsubscribes', () => {
    const fake = transport()
    const bridge = createBridge(fake)
    const listener = vi.fn()

    const unsubscribe = bridge.onStateChanged(listener)
    unsubscribe()
    fake.listeners.get(eventChannels['app:state-changed'])?.(state)

    expect(listener).not.toHaveBeenCalled()
  })
})
