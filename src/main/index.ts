import { join } from 'node:path'

import { app, BrowserWindow, session } from 'electron'

import { handleAppScheme, registerAppSchemePrivileges } from './app-scheme'
import { developmentContentSecurityPolicy } from './csp'
import { createMainWindow } from './window'

// Privileges must be granted before `app` is ready; the handler needs a ready
// session, so the two halves of the scheme are registered at different times.
registerAppSchemePrivileges()

const rendererOutput = join(__dirname, '../renderer')

app.whenReady().then(() => {
  // Production ignores ELECTRON_RENDERER_URL entirely: a development
  // convenience that survives packaging is a production backdoor.
  const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL

  if (devUrl === undefined) {
    handleAppScheme(rendererOutput)
  } else {
    applyDevelopmentContentSecurityPolicy()
  }

  createMainWindow(devUrl === undefined ? {} : { devUrl })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(devUrl === undefined ? {} : { devUrl })
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

/**
 * Development gets the policy as a header too, from the one place a dev server
 * can be taught to send one. Exactly two sources are relaxed — see `csp.ts`.
 */
function applyDevelopmentContentSecurityPolicy(): void {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [developmentContentSecurityPolicy],
      },
    })
  })
}
