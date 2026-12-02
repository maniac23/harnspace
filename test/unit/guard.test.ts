import { describe, expect, it } from 'vitest'

import { checkTrustedSender, type GuardEvent } from '../../src/main/ipc/guard'

const allowed = ['app://harnspace']

const event = (overrides: Partial<GuardEvent> = {}): GuardEvent => ({
  sender: { id: 1, mainFrame: { frameTreeNodeId: 7, processId: 3 } },
  senderFrame: { origin: 'app://harnspace', frameTreeNodeId: 7, processId: 3 },
  ...overrides,
})

describe('the trusted-sender guard', () => {
  it('accepts the main frame on an allowlisted origin from a registered window', () => {
    expect(checkTrustedSender(event(), allowed, (id) => id === 1)).toMatchObject({
      isTrusted: true,
      origin: 'app://harnspace',
      senderId: 1,
    })
  })

  it('refuses a frame that reports the same identity but a different origin', () => {
    const stranger = event({
      senderFrame: { origin: 'https://example.com', frameTreeNodeId: 7, processId: 3 },
    })
    expect(checkTrustedSender(stranger, allowed, () => true).isTrusted).toBe(false)
  })

  it('refuses a subframe even when its origin is allowlisted', () => {
    const subframe = event({
      senderFrame: { origin: 'app://harnspace', frameTreeNodeId: 8, processId: 3 },
    })
    expect(checkTrustedSender(subframe, allowed, () => true).isTrusted).toBe(false)
  })

  it('refuses a window this app did not create', () => {
    expect(checkTrustedSender(event(), allowed, () => false).isTrusted).toBe(false)
  })

  it('refuses a frame that has gone away', () => {
    expect(checkTrustedSender(event({ senderFrame: null }), allowed, () => true).isTrusted).toBe(false)
  })
})
