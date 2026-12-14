import { relative, sep } from 'node:path'

import { HOME_PREFIX } from '../../shared/scan'
import type { HomePath } from '../../shared/scan'
import type { HomeRoot } from '../paths'

/**
 * The one translation between a descriptor's display path (`~/…`) and the
 * scan's injected root. Nothing resolves `~` on its own.
 */

export const resolveHomePath = (home: HomeRoot, path: HomePath): string => home.resolve(path.slice(HOME_PREFIX.length))

export const displayHomePath = (home: HomeRoot, absolute: string): HomePath => {
  const inside = relative(home.root, absolute)
  if (inside.startsWith('..') || inside === '') {
    throw new Error(`not below the home root: ${absolute}`)
  }
  return `${HOME_PREFIX}${inside.split(sep).join('/')}`
}

/**
 * A path's one display form: home-relative inside the root, absolute outside.
 * A link's target is the case that needs the second half (`skills-ux.md`).
 */
export const displayPath = (home: HomeRoot, absolute: string): string =>
  home.isWithin(absolute) ? displayHomePath(home, absolute) : absolute
