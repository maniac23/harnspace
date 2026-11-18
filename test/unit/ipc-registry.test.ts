import { describe, expect, it, vi } from 'vitest'

import type { LogSink } from '../../src/main/diagnostics/log'
import type { SenderFacts } from '../../src/main/ipc/guard'
import { createInvoker, type ChannelHandlers } from '../../src/main/ipc/registry'
import { channelContracts, type Channel } from '../../src/shared/ipc/channels'
import { IPC_CHANNELS } from '../../src/shared/ipc/names'

const trusted: SenderFacts = { isTrusted: true, origin: 'app://agent-hub', senderId: 1 }
const untrusted: SenderFacts = { isTrusted: false, origin: 'https://example.com', senderId: 2 }

const fakeLog = (): LogSink => ({
  start: vi.fn(),
  emit: vi.fn(),
  rendererGone: vi.fn(),
  end: vi.fn(),
  sessionId: 'ses_test',
})

/**
 * Synthetic handlers for the registry seam; the app's own handlers are composed
 * in `src/main/composition.ts` and crossed through `createComposition` in the
 * composition and settings tests.
 */
const handlersFor = (overrides: Partial<ChannelHandlers> = {}): ChannelHandlers =>
  ({
    [IPC_CHANNELS.appState]: vi.fn(() => ({
      revision: 0,
      appVersion: '0.0.0',
      setupCompleted: false,
      settings: { theme: 'system', agentSelection: [] },
      scan: null,
    })),
    [IPC_CHANNELS.settingsSet]: vi.fn(() => null),
    ...overrides,
  }) as ChannelHandlers

const createHarness = (overrides: Partial<ChannelHandlers> = {}) => {
  const log = fakeLog()
  const handlers = handlersFor(overrides)
  return { log, handlers, invoke: createInvoker({ handlers, log }).invoke }
}

const channels = Object.keys(channelContracts) as Channel[]

describe('the channel registry', () => {
  it('names every channel domain:verb, with one prefix per group', () => {
    const groups = [...new Set(channels.map((channel) => channel.split(':')[0]))]

    for (const channel of channels) {
      expect(channel).toMatch(/^[a-z]+:[a-z][a-zA-Z]*$/)
    }
    expect(groups.sort()).toEqual(['app', 'settings'])
  })

  it('resolves an envelope for every channel instead of rejecting', async () => {
    const harness = createHarness()

    for (const channel of channels) {
      const result = await harness.invoke(channel, {}, trusted)
      expect(result.ok).toBeTypeOf('boolean')
    }
  })

  it('rejects an unknown key and never calls the handler, so main ignores nothing', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ [IPC_CHANNELS.settingsSet]: set })

    const result = await harness.invoke(IPC_CHANNELS.settingsSet, { theme: 'dark', reticle: true }, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'invalid-request' } })
    expect(set).not.toHaveBeenCalled()
  })

  it('rejects a request whose value is outside the union before the handler runs', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ [IPC_CHANNELS.settingsSet]: set })

    const result = await harness.invoke(IPC_CHANNELS.settingsSet, { theme: 'sepia' }, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'invalid-request' } })
    expect(set).not.toHaveBeenCalled()
  })

  it('rejects an absent request where one is required, before the handler runs', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ [IPC_CHANNELS.settingsSet]: set })

    const result = await harness.invoke(IPC_CHANNELS.settingsSet, null, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'invalid-request' } })
    expect(set).not.toHaveBeenCalled()
  })

  it('refuses an untrusted sender before parsing, so no disk is touched', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ [IPC_CHANNELS.settingsSet]: set })

    const result = await harness.invoke(IPC_CHANNELS.settingsSet, { theme: 'dark' }, untrusted)

    expect(result).toEqual({ ok: false, error: { code: 'untrusted-sender' } })
    expect(set).not.toHaveBeenCalled()
    expect(harness.log.emit).toHaveBeenCalledWith(
      'untrusted-sender',
      expect.objectContaining({ channel: IPC_CHANNELS.settingsSet }),
    )
  })

  it('turns a thrown handler into internal, logs the stack and puts none on the wire', async () => {
    const harness = createHarness({
      [IPC_CHANNELS.appState]: () => {
        throw new Error('the index is on fire')
      },
    })

    const result = await harness.invoke(IPC_CHANNELS.appState, undefined, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'internal' } })
    expect(JSON.stringify(result)).not.toContain('index is on fire')
    expect(harness.log.emit).toHaveBeenCalledWith(
      'handler-error',
      expect.objectContaining({ channel: IPC_CHANNELS.appState, code: 'internal' }),
    )
  })

  it('passes a valid request through unchanged and wraps the answer in the envelope', async () => {
    const harness = createHarness()

    const result = await harness.invoke(IPC_CHANNELS.settingsSet, { theme: 'dark' }, trusted)

    expect(result).toEqual({ ok: true, data: null })
  })
})
