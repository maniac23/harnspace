import { join } from 'node:path'

import { app, BrowserWindow, dialog, ipcMain, session } from 'electron'

import { developmentContentSecurityPolicy } from './csp'
import { openIndexDatabase, pruneCommittedJournal } from './db/database'
import { SCHEMA_VERSION } from './db/schema-version'
import { createLogSink, type LogSink } from './diagnostics/log'
import { logPath } from './diagnostics/paths'
import { resolveTheme } from './design-tokens'
import { pushState, registerChannels } from './ipc/channels'
import { createInvoker, type ChannelHandlers } from './ipc/registry'
import { resolveAppPaths, type AppPaths } from './paths'
import { handleAppScheme, registerAppSchemePrivileges, RENDERER_ORIGIN } from './renderer-host/scheme'
import { createSettingsStore } from './settings/store'
import { createAppStateSource } from './state/app-state'
import { IPC_CHANNELS } from '../shared/ipc/names'
import { createMainWindow, type MainWindowOptions } from './window'

// Privileges must be granted before `app` is ready; the handler needs a ready
// session, so the two halves of the scheme are registered at different times.
const BOOT_FAILURE = {
  openFailed: 'db-open-failed',
} as const

const MAIN_LOG_SOURCE = 'main'

const main = (): void => {
  registerAppSchemePrivileges()

  const paths = resolveAppPaths()

  // The lock is a data-layer requirement: two copies would both reconcile the
  // journal and both believe they hold the write mutex. A second instance opens
  // no file and writes no log line; the primary records `second-instance`.
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }

  const log = createLogSink({ file: paths.logFile, mirrorToConsole: !app.isPackaged })
  registerProcessHandlers(log)

  app.on('second-instance', () => {
    log.emit('second-instance', {})
    const [window] = BrowserWindow.getAllWindows()
    if (window === undefined) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })

  app.whenReady().then(() => {
    log.start(sessionStartFields())
    startApplication(paths, log)
  })

  app.on('will-quit', () => log.end('quit'))

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}

const startApplication = (paths: AppPaths, log: LogSink): void => {
  const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
  const rendererOutput = join(__dirname, '../renderer')
  const windowOptions: MainWindowOptions = devUrl === undefined ? { log } : { devUrl, log }

  if (devUrl === undefined) {
    handleAppScheme({ outputRoot: rendererOutput, origin: RENDERER_ORIGIN, theme: resolveTheme })
  } else {
    restrictDevelopmentContentSecurityPolicy(devUrl)
  }

  const migrationsFolder = app.isPackaged ? join(process.resourcesPath, 'drizzle') : join(app.getAppPath(), 'drizzle')

  // Synchronous and before the window: every screen reads from this file.
  let opened: ReturnType<typeof openIndexDatabase>
  try {
    opened = openIndexDatabase({
      file: paths.databaseFile,
      migrationsFolder,
      onVersionSkew: shouldResetIndex,
    })
  } catch (error) {
    log.emit('handler-error', {
      channel: MAIN_LOG_SOURCE,
      code: 'internal',
      message: error instanceof Error ? error.message : 'unknown',
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (devUrl !== undefined) console.error('index did not open', error)
    showBootFailure(devUrl, BOOT_FAILURE.openFailed, log)
    return
  }

  if (opened.kind === 'version-skew') {
    log.emit('db-version-skew', { appSchema: SCHEMA_VERSION, fileVersion: opened.fileVersion })
    app.quit()
    return
  }

  if (opened.kind === 'failed') {
    log.emit('handler-error', {
      channel: MAIN_LOG_SOURCE,
      code: 'internal',
      message: `index did not open: ${opened.code}`,
    })
    if (devUrl !== undefined) console.error(`index did not open: ${opened.code}`)
    showBootFailure(devUrl, BOOT_FAILURE.openFailed, log)
    return
  }

  if (opened.versionSkew !== undefined) {
    log.emit('db-version-skew', { appSchema: SCHEMA_VERSION, fileVersion: opened.versionSkew })
  }

  if (opened.applied > 0) log.emit('migration', { applied: opened.applied, schemaVersion: SCHEMA_VERSION })
  pruneCommittedJournal(opened.db)
  if (opened.quarantined !== null) {
    log.emit('db-quarantine', { path: logPath(opened.quarantined, app.getPath('home'), 'index') })
    if (opened.versionSkew === undefined) showQuarantineNotice(opened.quarantined)
  }

  const settings = createSettingsStore({ db: opened.db, log })
  const state = createAppStateSource({ settings, appVersion: app.getVersion() })
  const handlers: ChannelHandlers = {
    [IPC_CHANNELS.appState]: () => state.current(),
    [IPC_CHANNELS.settingsSet]: (patch) => {
      pushState(state.applySettingsPatch(patch))
      return null
    },
  }

  registerChannels({
    ipcMain,
    invoker: createInvoker({ handlers, log }),
    allowedOrigins: devUrl === undefined ? [RENDERER_ORIGIN] : [new URL(devUrl).origin, RENDERER_ORIGIN],
  })

  createMainWindow(windowOptions)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(windowOptions)
  })
}

/**
 * The version-skew prompt is the blocking screen: Quit leaves the newer file
 * untouched, Reset renames it aside and starts fresh. Resetting never happens
 * without an answer, because the file holds the only managed baseline.
 */
const shouldResetIndex = (fileVersion: number): boolean => {
  const choice = dialog.showMessageBoxSync({
    type: 'error',
    buttons: ['Quit', 'Reset the index'],
    defaultId: 0,
    cancelId: 0,
    message: 'Agent Hub cannot open its index',
    detail: `The index was written by a newer version of Agent Hub (schema ${fileVersion}). Resetting moves it aside and starts a fresh one. Managed installations become Detected; backups and the moved file are kept.`,
  })
  return choice === 1
}

const showQuarantineNotice = (path: string): void => {
  dialog.showMessageBoxSync({
    type: 'warning',
    buttons: ['OK'],
    message: 'Agent Hub rebuilt its index',
    detail: `The index file could not be read and was moved to:\n${path}\n\nManaged installations are now Detected. Backups are unaffected.`,
  })
}

/**
 * A version skew and a failed open are blocking by design: there is no degraded
 * mode, because every screen reads from the database. A packaged build shows
 * the script-free failure page; development has no built renderer to serve, so
 * it says so in the terminal and exits.
 */
const showBootFailure = (devUrl: string | undefined, code: string, log: LogSink): void => {
  if (devUrl !== undefined) {
    app.quit()
    return
  }
  createMainWindow({ failureCode: code, log })
}

const sessionStartFields = (): Parameters<LogSink['start']>[0] => ({
  appVersion: app.getVersion(),
  electron: process.versions.electron ?? 'unknown',
  chromium: process.versions.chrome ?? 'unknown',
  node: process.versions.node,
  macOS: process.getSystemVersion(),
  arch: process.arch,
  locale: app.getLocale(),
  isPackaged: app.isPackaged,
})

/**
 * Log synchronously, then exit: the event loop may not run again, and resuming
 * after an uncaught exception is unsafe. Electron's own dialog would leave a
 * process running in an undefined state with no record.
 */
const registerProcessHandlers = (log: LogSink): void => {
  process.on('uncaughtException', (error) => {
    log.emit('handler-error', {
      channel: MAIN_LOG_SOURCE,
      code: 'internal',
      message: error.message,
      stack: error.stack,
    })
    app.exit(1)
  })

  process.on('unhandledRejection', (reason) => {
    log.emit('unhandled-rejection', {
      message: reason instanceof Error ? reason.message : String(reason),
    })
    app.exit(1)
  })
}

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

main()
