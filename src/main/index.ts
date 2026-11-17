import { join } from 'node:path'

import { app, BrowserWindow, session } from 'electron'

import { developmentContentSecurityPolicy } from './csp'
import { resolveTheme } from './design-tokens'
import { handleAppScheme, registerAppSchemePrivileges, RENDERER_ORIGIN } from './renderer-host/scheme'
import { createMainWindow, type MainWindowOptions } from './window'

// Privileges must be granted before `app` is ready; the handler needs a ready
// session, so the two halves of the scheme are registered at different times.
registerAppSchemePrivileges()

const rendererOutput = join(__dirname, '../renderer')

app.whenReady().then(() => {
  // Production ignores ELECTRON_RENDERER_URL entirely: a development
  // convenience that survives packaging is a production backdoor.
  const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
  const windowOptions: MainWindowOptions = devUrl === undefined ? {} : { devUrl }

  if (devUrl === undefined) {
    handleAppScheme({ outputRoot: rendererOutput, origin: RENDERER_ORIGIN, theme: resolveTheme })
  } else {
    restrictDevelopmentContentSecurityPolicy(devUrl)
  }

  createMainWindow(windowOptions)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(windowOptions)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

/**
 * Development gets the policy as a header too, from the one place a dev server
 * can be taught to send one — and only on the dev server's origin, so the two
 * origins keep exactly two branches.
 */
const restrictDevelopmentContentSecurityPolicy = (devUrl: string): void => {
  const devOrigin = new URL(devUrl).origin

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (!details.url.startsWith(devOrigin)) {
      callback({ responseHeaders: details.responseHeaders })
      return
    }

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [developmentContentSecurityPolicy],
      },
    })
  })
}
