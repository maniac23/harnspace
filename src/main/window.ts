import { app, BrowserWindow } from 'electron'

import { canvasColour, resolveTheme, windowChrome } from './design-tokens'
import { ERROR_PAGE_PATH, RENDERER_ORIGIN } from './renderer-host/scheme'

/** Where every launch starts until Setup exists (#43). */
const FIRST_ROUTE = '/dashboard'

export interface MainWindowOptions {
  /** The Vite dev server's base URL. Absent in a packaged app. */
  readonly devUrl?: string
}

/**
 * One window, one session, no partition. The window is created hidden and shown
 * on `ready-to-show`, so the first thing the user sees is the resolved canvas
 * with the first route already painted.
 */
export const createMainWindow = (options: MainWindowOptions = {}): BrowserWindow => {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: canvasColour(resolveTheme()),
    ...windowChrome,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      devTools: !app.isPackaged,
    },
  })

  const documentOrigin = options.devUrl === undefined ? RENDERER_ORIGIN : new URL(options.devUrl).origin
  const errorPageUrl = `${RENDERER_ORIGIN}${ERROR_PAGE_PATH}`
  const failureUrl = (code: string): string => `${errorPageUrl}?code=${encodeURIComponent(code)}`

  // The log sink arrives in #18; until then a failure is at least visible in
  // the terminal that launched the build.
  const showFailurePage = (code: string): void => {
    console.error(`renderer failed: ${code}`)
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

  webContents.on('did-fail-load', (_event, errorCode, _description, failedUrl, isMainFrame) => {
    if (!isMainFrame || failedUrl.startsWith(errorPageUrl)) return
    // In development Electron's own page is the better diagnostic; the
    // script-free page is for a build the user cannot debug.
    showFailurePage(String(errorCode))
  })

  // A refusal from the scheme is a 404 with an empty body, which is a blank
  // window rather than an honest failure. The status is only known once the
  // navigation commits.
  webContents.on('did-navigate', (_event, url, httpResponseCode) => {
    if (httpResponseCode < 400 || url.startsWith(errorPageUrl)) return
    showFailurePage(`${httpResponseCode}`)
  })

  webContents.on('render-process-gone', (_event, details) => showFailurePage(details.reason))

  // In development the renderer's console is otherwise visible only in devtools,
  // which nobody is watching. CSP violations, Vue warnings and failed module
  // loads land here instead, in the terminal that started the app.
  if (!app.isPackaged) {
    webContents.on('console-message', ({ level, message, sourceId, lineNumber }) => {
      console.log(`[renderer:${level}] ${message} (${sourceId}:${lineNumber})`)
    })
  }

  window.once('ready-to-show', () => window.show())

  void window.loadURL(`${options.devUrl ?? RENDERER_ORIGIN}${FIRST_ROUTE}`)

  return window
}

const originOf = (url: string): string | undefined => {
  try {
    return new URL(url).origin
  } catch {
    return undefined
  }
}
