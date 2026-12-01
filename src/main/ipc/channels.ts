import type { IpcMain, WebContents } from 'electron'

import type { ScanProgress } from '../../shared/ipc/events'
import type { AppState } from '../../shared/ipc/state'
import type { WriteProgress } from '../../shared/write'
import { eventChannels, invokeChannels, type EventChannel } from '../../shared/ipc/names'
import type { LogSink } from '../diagnostics/log'
import { registerDiagnosticReports } from './diagnostics-report'
import { checkTrustedSender, guardEventOf } from './guard'
import type { Invoker } from './registry'

const windows = new Map<number, WebContents>()

export const registerWindow = (contents: WebContents): void => {
  windows.set(contents.id, contents)
  contents.once('destroyed', () => windows.delete(contents.id))
}

export const isRegisteredWindow = (id: number): boolean => windows.has(id)

export interface RegisterChannelsOptions {
  readonly ipcMain: IpcMain
  readonly invoker: Invoker
  readonly log: LogSink
  readonly allowedOrigins: readonly string[]
}

/** One registration per listed channel; the registry's check guarantees each has a contract. */
export const registerChannels = (options: RegisterChannelsOptions): void => {
  for (const channel of invokeChannels) {
    options.ipcMain.handle(channel, (event, request: unknown) => {
      const sender = checkTrustedSender(guardEventOf(event), options.allowedOrigins, isRegisteredWindow)
      return options.invoker.invoke(channel, request, sender)
    })
  }

  // The one fire-and-forget direction: no reply, and the same guard first.
  registerDiagnosticReports({
    ipcMain: options.ipcMain,
    log: options.log,
    allowedOrigins: options.allowedOrigins,
    isRegisteredWindow,
  })
}

/** One send per registered window; nothing ever reaches `webContents.getAllWebContents()`. */
const broadcast = (channel: EventChannel, payload: unknown): void => {
  for (const contents of windows.values()) {
    if (!contents.isDestroyed()) contents.send(channel, payload)
  }
}

/** A whole state push, to the windows this app created and no other. */
export const pushState = (state: AppState): void => broadcast(eventChannels['app:state-changed'], state)

/** Advisory and lossy: no terminal message, because the state push ends the display. */
export const pushScanProgress = (progress: ScanProgress): void => broadcast(eventChannels['scan:progress'], progress)

/** One event per journal state, before the action it describes (`ipc.md`). */
export const pushWriteProgress = (progress: WriteProgress): void =>
  broadcast(eventChannels['writes:progress'], progress)
