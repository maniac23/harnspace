import { nativeTheme } from 'electron'
import type { BrowserWindowConstructorOptions } from 'electron'

import tokens from '../tokens/tokens.json'

export type ThemeName = 'light' | 'dark'

/** The system appearance, resolved in main so the window and the document agree. */
export const resolveTheme = (): ThemeName => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light')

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
