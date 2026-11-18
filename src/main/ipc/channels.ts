import type { IpcMain, WebContents } from 'electron'

import { channelContracts, type Channel } from '../../shared/ipc/channels'
import type { AppState } from '../../shared/ipc/state'
import { IPC_CHANNELS } from '../../shared/ipc/names'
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

/** One registration per contract row; nothing outside the registry is reachable. */
export const registerChannels = (options: RegisterChannelsOptions): void => {
  const channels = Object.keys(channelContracts) as Channel[]

  for (const channel of channels) {
    options.ipcMain.handle(channel, (event, request: unknown) => {
      const sender = checkTrustedSender(guardEventOf(event), options.allowedOrigins, isRegisteredWindow)
      return options.invoker.invoke(channel, request, sender)
    })
  }
}

/** A whole state push, to the windows this app created and no other. */
export const pushState = (state: AppState): void => {
  for (const contents of windows.values()) {
    if (!contents.isDestroyed()) contents.send(IPC_CHANNELS.stateChanged, state)
  }
}
