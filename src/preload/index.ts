import { contextBridge, ipcRenderer } from 'electron'

import { createBridge } from './bridge'

/**
 * `contextBridge` exposes this object and nothing else: no `ipcRenderer`, no
 * `process`, no `require`. The sandboxed preload bundles no Zod — only channel
 * names and types cross into it (`docs/architecture/ipc.md`).
 */
const bridge = createBridge({
  invoke: (channel, request) => ipcRenderer.invoke(channel, request),
  send: (channel, payload) => ipcRenderer.send(channel, payload),
  on: (channel, listener) => {
    ipcRenderer.on(channel, (_event, payload: unknown) => listener(payload))
  },
})

contextBridge.exposeInMainWorld('harnspace', bridge)
