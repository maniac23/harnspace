import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'

export interface SenderFacts {
  readonly isTrusted: boolean
  readonly origin: string
  readonly senderId: number
}

/** The structural half of `IpcMainInvokeEvent` the guard reads. */
export interface GuardEvent {
  readonly sender: { readonly id: number; readonly mainFrame: FrameIdentity | null }
  readonly senderFrame: (FrameIdentity & { readonly origin: string }) | null
}

interface FrameIdentity {
  readonly frameTreeNodeId: number
  readonly processId: number
}

/**
 * Four conditions, all of them necessary: a live frame, the main frame, an
 * allowlisted origin and a `webContents` this app created. The origin is
 * checked rather than the URL because `about:blank` and `blob:` identify
 * nothing. A failure is logged by the caller and never throws.
 *
 * The main-frame check compares identity fields, not object references: the
 * `senderFrame` in an IPC event and `sender.mainFrame` are different wrappers
 * for the same frame.
 */
export const checkTrustedSender = (
  event: GuardEvent,
  allowedOrigins: readonly string[],
  isRegisteredWindow: (id: number) => boolean,
): SenderFacts => {
  const frame = event.senderFrame
  const origin = frame?.origin ?? 'unknown'
  const senderId = event.sender.id
  const mainFrame = event.sender.mainFrame

  const isTrusted =
    frame !== null &&
    mainFrame !== null &&
    frame.frameTreeNodeId === mainFrame.frameTreeNodeId &&
    frame.processId === mainFrame.processId &&
    allowedOrigins.includes(frame.origin) &&
    isRegisteredWindow(senderId)

  return { isTrusted, origin, senderId }
}

/** Electron's invoke and message events are both structurally wider than `GuardEvent`. */
export const guardEventOf = (event: IpcMainInvokeEvent | IpcMainEvent): GuardEvent => {
  const frame = event.senderFrame
  const mainFrame = event.sender.mainFrame
  return {
    sender: {
      id: event.sender.id,
      mainFrame:
        mainFrame === null ? null : { frameTreeNodeId: mainFrame.frameTreeNodeId, processId: mainFrame.processId },
    },
    senderFrame:
      frame === null
        ? null
        : { origin: frame.origin, frameTreeNodeId: frame.frameTreeNodeId, processId: frame.processId },
  }
}
