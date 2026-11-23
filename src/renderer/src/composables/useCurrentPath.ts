import { useRoute } from 'vue-router'

export interface CurrentPathOptions {
  /** A pane is current only at its own path; a section also owns its children. */
  readonly exact?: boolean
}

/**
 * One rule for `aria-current`: a link is current at its own path and, unless
 * `exact`, under it. Shared because the navigation column and the Settings
 * pane links must answer the same question the same way.
 */
export const useCurrentPath = (options: CurrentPathOptions = {}): { isCurrent: (path: string) => boolean } => {
  const route = useRoute()

  const isCurrent = (path: string): boolean =>
    route.path === path || (options.exact !== true && route.path.startsWith(`${path}/`))

  return { isCurrent }
}
