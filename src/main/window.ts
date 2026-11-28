import { join } from 'node:path'

import { app, BrowserWindow } from 'electron'

import { windowChrome } from './design-tokens'
import type { LogSink } from './diagnostics/log'
import { registerWindow } from './ipc/channels'
import { ERROR_PAGE_PATH, RENDERER_ORIGIN } from './renderer-host/scheme'

/** Where every launch starts, and the only exception: a first run. */
export const START_ROUTES = {
  dashboard: '/dashboard',
  setup: '/setup/1',
} as const

export type StartRoute = (typeof START_ROUTES)[keyof typeof START_ROUTES]

export interface MainWindowOptions {
  /** The Vite dev server's base URL. Absent in a packaged app. */
  readonly devUrl?: string
  /** The route main chose before creating the window; main owns startup ordering. */
  readonly startRoute?: StartRoute
  /** When boot cannot open the database, the window shows the failure page. */
  readonly failureCode?: string
  /** The window's own failures go to the one sink; main resolves it first. */
  readonly log: LogSink
}

/**
 * One window, one session, no partition. The window is created hidden and shown
 * on `ready-to-show`, so the first thing the user sees is the first route
 * already painted. Its backing surface is transparent, not the resolved canvas:
 * the sidebar's native vibrancy is underneath the document, and an opaque
 * backing colour would paint over it. The document paints the content column
 * itself, so there is nothing white to flash before that first frame.
 */
export const createMainWindow = (options: MainWindowOptions): BrowserWindow => {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    ...windowChrome,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      devTools: !app.isPackaged,
    },
  })

  registerWindow(window.webContents)

  const documentOrigin = options.devUrl === undefined ? RENDERER_ORIGIN : new URL(options.devUrl).origin
  const errorPageUrl = `${RENDERER_ORIGIN}${ERROR_PAGE_PATH}`
  const failureUrl = (code: string): string => `${errorPageUrl}?code=${encodeURIComponent(code)}`

  // In development Electron's own page is the better diagnostic; the
  // script-free page is for a build the user cannot debug.
  const showFailurePage = (code: string): void => {
    if (!app.isPackaged) {
      webContents.reload()
      return
    }
    void webContents.loadURL(failureUrl(code))
  }

  const { webContents } = window

  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  webContents.on('will-navigate', (event, url) => {
    if (originOf(url) !== documentOrigin) event.preventDefault()
  })
  webContents.on('will-attach-webview', (event) => event.preventDefault())
  webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  webContents.on('did-fail-load', (_event, errorCode, description, failedUrl, isMainFrame) => {
    options.log.emit('did-fail-load', { errorCode, description, isMainFrame })
    if (!isMainFrame || failedUrl.startsWith(errorPageUrl)) return
    showFailurePage(String(errorCode))
  })

  // A refusal from the scheme is a 404 with an empty body, which is a blank
  // window rather than an honest failure. The status is only known once the
  // navigation commits.
  webContents.on('did-navigate', (_event, url, httpResponseCode) => {
    if (httpResponseCode < 400 || url.startsWith(errorPageUrl)) return
    options.log.emit('did-fail-load', {
      errorCode: httpResponseCode,
      description: `navigation failed with status ${httpResponseCode}`,
      isMainFrame: true,
    })
    showFailurePage(`${httpResponseCode}`)
  })

  webContents.on('render-process-gone', (_event, details) => {
    options.log.rendererGone(details.reason, details.exitCode)
    showFailurePage(details.reason)
  })

  // In development the renderer's console is otherwise visible only in devtools,
  // which nobody is watching. CSP violations, Vue warnings and failed module
  // loads land here instead, in the terminal that started the app.
  if (!app.isPackaged) {
    webContents.on('console-message', ({ level, message, sourceId, lineNumber }) => {
      console.log(`[renderer:${level}] ${message} (${sourceId}:${lineNumber})`)
    })
  }

  window.once('ready-to-show', () => window.show())

  if (options.failureCode !== undefined) {
    void window.loadURL(failureUrl(options.failureCode))
  } else {
    void window.loadURL(`${options.devUrl ?? RENDERER_ORIGIN}${options.startRoute ?? START_ROUTES.dashboard}`)
  }

  return window
}

const originOf = (url: string): string | undefined => {
  try {
    return new URL(url).origin
  } catch {
    return undefined
  }
}
