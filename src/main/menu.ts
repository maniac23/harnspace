import type { MenuItemConstructorOptions } from 'electron'

/** The name tests expect by default; production passes `app.getName()`. */
const APP_NAME = 'Harnspace'

/**
 * The releases page `Check for Updates…` opens. The app has no in-app updater:
 * this URL is handed to the default browser and is the app's only outbound
 * action.
 */
export const RELEASES_URL = 'https://github.com/maniac23/harnspace/releases/latest'

export interface MenuHandlers {
  /** Show the native panel, which carries the packaged app's version. */
  readonly showAboutPanel: () => void
  /** Production passes `shell.openExternal`. */
  readonly openExternal: (url: string) => void
}

/**
 * The whole application menu as Electron's description. It is pure on purpose:
 * the side effects arrive as handlers, so the template can be asserted without
 * Electron. Every item is a role or an explicit handler, and there is no View
 * menu — therefore no Reload, Force Reload or Toggle Developer Tools.
 */
export const buildMenuTemplate = (handlers: MenuHandlers, appName = APP_NAME): MenuItemConstructorOptions[] => [
  {
    label: appName,
    submenu: [
      { label: `About ${appName}`, click: handlers.showAboutPanel },
      { type: 'separator' },
      { label: 'Check for Updates…', click: () => handlers.openExternal(RELEASES_URL) },
      { type: 'separator' },
      { role: 'services' },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      { type: 'separator' },
      { role: 'quit' },
    ],
  },
  {
    label: 'Edit',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'pasteAndMatchStyle' },
      { role: 'delete' },
      { role: 'selectAll' },
    ],
  },
  {
    label: 'Window',
    submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }],
  },
]
