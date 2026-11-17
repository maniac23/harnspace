import type { BrowserWindowConstructorOptions } from 'electron'

import tokens from '../../docs/design/tokens.json'

export type ThemeName = 'light' | 'dark'

/** The window's paint colour, taken from the same token file the renderer uses. */
export function canvasColour(theme: ThemeName): string {
  return tokens.color[theme].canvas
}

type WindowChrome = Pick<
  BrowserWindowConstructorOptions,
  'titleBarStyle' | 'vibrancy' | 'visualEffectState' | 'trafficLightPosition'
>

/**
 * Chrome the main process must own — everything the window needs before a
 * document exists. Values come from `tokens.json`; a literal here would be a
 * second copy of the visual language. The casts are limited to Electron's
 * closed unions, which JSON cannot express.
 */
export const windowChrome: WindowChrome = {
  titleBarStyle: tokens.glass.titleBarStyle as WindowChrome['titleBarStyle'],
  vibrancy: tokens.glass.vibrancy as WindowChrome['vibrancy'],
  visualEffectState: tokens.glass.visualEffectState as WindowChrome['visualEffectState'],
  trafficLightPosition: tokens.glass.trafficLightPosition,
}
