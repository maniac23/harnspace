import { describe, expect, it, vi } from 'vitest'

import type { LogSink } from '../../src/main/diagnostics/log'
import type { SenderFacts } from '../../src/main/ipc/guard'
import { createInvoker, type ChannelHandlers } from '../../src/main/ipc/registry'
import { StateCompositionError } from '../../src/main/state/app-state'
import { channelContracts } from '../../src/shared/ipc/channels'
import { invokeChannels } from '../../src/shared/ipc/names'
import { AppStateSchema, type AppState } from '../../src/shared/ipc/state'

const trusted: SenderFacts = { isTrusted: true, origin: 'app://harnspace', senderId: 1 }
const untrusted: SenderFacts = { isTrusted: false, origin: 'https://example.com', senderId: 2 }

const fakeLog = (): LogSink => ({
  start: vi.fn(),
  emit: vi.fn(),
  rendererGone: vi.fn(),
  end: vi.fn(),
  sessionId: 'ses_test',
  file: '/tmp/harnspace/main.log',
})

const BOOT_STATE: AppState = {
  revision: 0,
  appVersion: '0.0.0',
  setupCompleted: false,
  settings: { theme: 'system', agentSelection: [] },
  availability: [],
  adapters: [],
  scan: null,
  lastScanOutcome: null,
  backups: [],
  backupsPruned: 0,
  recoveries: [],
}

/**
 * Synthetic handlers for the registry seam; the app's own handlers are composed
 * in `src/main/composition.ts` and crossed through `createComposition` in the
 * composition and settings tests. Annotated, not cast, so a channel added to the
 * list fails the compiler by name until it has a fixture here.
 */
const handlersFor = (overrides: Partial<ChannelHandlers> = {}): ChannelHandlers => ({
  'app:state': vi.fn(() => BOOT_STATE),
  'app:completeSetup': vi.fn(() => null),
  'app:resetIndex': vi.fn(() => null),
  'scan:start': vi.fn(() => null),
  'scan:cancel': vi.fn(() => null),
  'writes:previewInstall': vi.fn(() => ({ kind: 'cancelled' as const })),
  'writes:previewRemove': vi.fn(() => ({ kind: 'cancelled' as const })),
  'writes:previewRestore': vi.fn(() => ({ kind: 'cancelled' as const })),
  'writes:execute': vi.fn(() => ({ status: 'committed' as const, pruned: 0 })),
  'backups:delete': vi.fn(() => null),
  'settings:set': vi.fn(() => null),
  'system:reveal': vi.fn(() => null),
  'mcp:copyJson': vi.fn(() => null),
  'diagnostics:copySnapshot': vi.fn(() => null),
  ...overrides,
})

const createHarness = (overrides: Partial<ChannelHandlers> = {}) => {
  const log = fakeLog()
  const handlers = handlersFor(overrides)
  return { log, handlers, invoke: createInvoker({ handlers, log }).invoke }
}

const groupsOf = (channels: readonly string[]): string[] =>
  [...new Set(channels.map((channel) => channel.split(':')[0] ?? channel))].sort()

/** A composed state outside its union: the composer's own throw, caught at composition. */
const stateOutsideTheUnion = (): StateCompositionError => {
  const parsed = AppStateSchema.safeParse({
    ...BOOT_STATE,
    settings: { theme: 'sepia', agentSelection: [] },
  })
  if (parsed.success) throw new Error('the fixture was supposed to be refused')
  return new StateCompositionError(parsed.error)
}

describe('the channel registry', () => {
  it('names every channel domain:verb, with one prefix per group', () => {
    for (const channel of invokeChannels) {
      expect(channel).toMatch(/^[a-z]+:[a-z][a-zA-Z]*$/)
    }
    expect(groupsOf(invokeChannels)).toEqual(groupsOf(Object.keys(channelContracts)))
  })

  it('resolves an envelope for every channel instead of rejecting', async () => {
    const harness = createHarness()

    for (const channel of invokeChannels) {
      const result = await harness.invoke(channel, {}, trusted)
      expect(result.ok).toBeTypeOf('boolean')
    }

    // A channel with no handler used to slip through as `internal`; the list is
    // what the harness answers for, so an omission is named rather than wrapped.
    expect(harness.log.emit).not.toHaveBeenCalledWith('handler-error', expect.anything())
  })

  it('rejects an unknown key and never calls the handler, so main ignores nothing', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ 'settings:set': set })

    const result = await harness.invoke('settings:set', { theme: 'dark', reticle: true }, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'invalid-request' } })
    expect(set).not.toHaveBeenCalled()
  })

  it('rejects a request whose value is outside the union before the handler runs', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ 'settings:set': set })

    const result = await harness.invoke('settings:set', { theme: 'sepia' }, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'invalid-request' } })
    expect(set).not.toHaveBeenCalled()
  })

  it('rejects an absent request where one is required, before the handler runs', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ 'settings:set': set })

    const result = await harness.invoke('settings:set', null, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'invalid-request' } })
    expect(set).not.toHaveBeenCalled()
  })

  it('refuses an untrusted sender before parsing, so no disk is touched', async () => {
    const set = vi.fn(() => null)
    const harness = createHarness({ 'settings:set': set })

    const result = await harness.invoke('settings:set', { theme: 'dark' }, untrusted)

    expect(result).toEqual({ ok: false, error: { code: 'untrusted-sender' } })
    expect(set).not.toHaveBeenCalled()
    expect(harness.log.emit).toHaveBeenCalledWith(
      'untrusted-sender',
      expect.objectContaining({ channel: 'settings:set' }),
    )
  })

  it('turns a thrown handler into internal, logs the stack and puts none on the wire', async () => {
    const harness = createHarness({
      'app:state': () => {
        throw new Error('the index is on fire')
      },
    })

    const result = await harness.invoke('app:state', undefined, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'internal' } })
    expect(JSON.stringify(result)).not.toContain('index is on fire')
    expect(harness.log.emit).toHaveBeenCalledWith(
      'handler-error',
      expect.objectContaining({ channel: 'app:state', code: 'internal' }),
    )
    expect(harness.log.emit).not.toHaveBeenCalledWith('state-invalid', expect.anything())
  })

  it('names a refused composition once, in the paths invalid-request writes, and puts nothing else on the wire', async () => {
    const harness = createHarness({
      'app:state': () => {
        throw stateOutsideTheUnion()
      },
    })

    const result = await harness.invoke('app:state', undefined, trusted)

    expect(result).toEqual({ ok: false, error: { code: 'internal' } })
    expect(JSON.stringify(result)).not.toContain('sepia')
    expect(harness.log.emit).toHaveBeenCalledTimes(1)
    expect(harness.log.emit).toHaveBeenCalledWith('state-invalid', { issues: ['settings.theme'] })

    // The same failure at the request boundary spells its path the same way, so
    // one field name greps across both events.
    await harness.invoke('settings:set', { theme: 'sepia' }, trusted)
    expect(harness.log.emit).toHaveBeenCalledWith('invalid-request', { channel: 'settings:set', issues: ['theme'] })
  })

  it('passes a valid request through unchanged and wraps the answer in the envelope', async () => {
    const harness = createHarness()

    const result = await harness.invoke('settings:set', { theme: 'dark' }, trusted)

    expect(result).toEqual({ ok: true, data: null })
  })
})
