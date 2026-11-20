import type { IpcMain, WebContents } from 'electron'

import type { AppState } from '../../shared/ipc/state'
import { eventChannels, invokeChannels } from '../../shared/ipc/names'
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
}

/** A whole state push, to the windows this app created and no other. */
export const pushState = (state: AppState): void => {
  for (const contents of windows.values()) {
    if (!contents.isDestroyed()) contents.send(eventChannels['app:state-changed'], state)
  }
}
