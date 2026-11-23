import type { Theme } from '../../../shared/ipc/state'

/**
 * The three theme choices and their copy, shared by Setup and Settings so the
 * two screens cannot describe the same preference differently.
 */
export interface ThemeOption {
  readonly value: Theme
  readonly label: string
  readonly description: string
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  { value: 'light', label: 'Light', description: 'A bright interface for a bright room.' },
  { value: 'dark', label: 'Dark', description: 'A dim interface for a dim room.' },
  { value: 'system', label: 'System', description: 'Follow macOS and switch with it.' },
]
