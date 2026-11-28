import { nativeTheme } from 'electron'
import type { BrowserWindowConstructorOptions } from 'electron'

import type { Theme } from '../shared/ipc/state'
import tokens from '../tokens/tokens.json'

export type ThemeName = 'light' | 'dark'

/** The scheme's resolved theme; `themeSource` is already applied, so this follows the saved setting, with `system` resolving through macOS. */
export const resolveTheme = (): ThemeName => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light')

/**
 * The saved setting drives native appearance too: vibrancy and the traffic
 * lights resolve from the same theme as the document. `system` keeps following
 * macOS, which is exactly what `themeSource` means.
 */
export const applyThemeSource = (theme: Theme): void => {
  nativeTheme.themeSource = theme
}

type WindowChrome = Pick<
  BrowserWindowConstructorOptions,
  'titleBarStyle' | 'vibrancy' | 'visualEffectState' | 'trafficLightPosition' | 'backgroundColor' | 'transparent'
>

/**
 * Chrome the main process must own — everything the window needs before a
 * document exists. Values come from `tokens.json`; a literal here would be a
 * second copy of the visual language. The casts are limited to Electron's
 * closed unions, which JSON cannot express.
 */
export const windowChrome: WindowChrome = {
  backgroundColor: tokens.glass.windowBackground,
  transparent: tokens.glass.windowTransparent,
  titleBarStyle: tokens.glass.titleBarStyle as WindowChrome['titleBarStyle'],
  vibrancy: tokens.glass.vibrancy as WindowChrome['vibrancy'],
  visualEffectState: tokens.glass.visualEffectState as WindowChrome['visualEffectState'],
  trafficLightPosition: tokens.glass.trafficLightPosition,
}
