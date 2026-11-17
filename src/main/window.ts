import { app, BrowserWindow, nativeTheme } from 'electron'

import { ERROR_PAGE_PATH, RENDERER_ORIGIN } from './app-scheme'
import { canvasColour, windowChrome, type ThemeName } from './design-tokens'

/** Where every launch starts until Setup exists (#43). */
const FIRST_ROUTE = '/dashboard'

export interface MainWindowOptions {
  /** The Vite dev server's base URL. Absent in a packaged app. */
  devUrl?: string
}

/**
 * One window, one session, no partition. The window is created hidden and shown
 * on `ready-to-show`, so the first thing the user sees is the resolved canvas
 * with the first route already painted.
 */
export function createMainWindow(options: MainWindowOptions = {}): BrowserWindow {
  const theme: ThemeName = nativeTheme.shouldUseDarkColors ? 'dark' : 'light'

  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: canvasColour(theme),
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

  const { webContents } = window

  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  webContents.on('will-navigate', (event, url) => {
    if (originOf(url) !== documentOrigin) event.preventDefault()
  })
  webContents.on('will-attach-webview', (event) => event.preventDefault())
  webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  webContents.on('did-fail-load', (_event, errorCode, _description, failedUrl, isMainFrame) => {
    if (!isMainFrame) return
    // In development Electron's own page is the better diagnostic; the
    // script-free page is for a build the user cannot debug.
    if (!app.isPackaged) return
    if (failedUrl.startsWith(errorPageUrl)) return

    // The log sink arrives in #18; until then the failure is at least visible
    // in the terminal that launched the build.
    console.error(`main frame failed to load: ${failedUrl} (${errorCode})`)
    void webContents.loadURL(`${errorPageUrl}?code=${errorCode}&theme=${theme}`)
  })

  webContents.on('render-process-gone', (_event, details) => {
    if (!app.isPackaged) {
      webContents.reload()
      return
    }
    console.error(`renderer process gone: ${details.reason}`)
    void webContents.loadURL(`${errorPageUrl}?code=${details.reason}&theme=${theme}`)
  })

  window.once('ready-to-show', () => window.show())

  void window.loadURL(`${options.devUrl ?? RENDERER_ORIGIN}${FIRST_ROUTE}`)

  return window
}

function originOf(url: string): string | undefined {
  try {
    return new URL(url).origin
  } catch {
    return undefined
  }
}
