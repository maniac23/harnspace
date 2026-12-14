import { realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'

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

/**
 * A realpath re-rooted under the home's lexical root. realpath also resolves
 * the ancestors of the home itself (`/var` on macOS is reached through
 * `/private/var`), which would turn `~/…` into an absolute path; when the
 * path is inside the real home, this returns its `home.root` form.
 */
export const realPathInHome = (home: HomeRoot, absolute: string): string => {
  let realHome: string
  try {
    realHome = realpathSync(home.root)
  } catch {
    return absolute
  }
  const inside = relative(realHome, absolute)
  return inside === '' || (!inside.startsWith('..') && !isAbsolute(inside)) ? join(home.root, inside) : absolute
}

/** A realpath in its display form, map-and-format in one step. */
export const displayRealPath = (home: HomeRoot, absolute: string): string =>
  displayPath(home, realPathInHome(home, absolute))
