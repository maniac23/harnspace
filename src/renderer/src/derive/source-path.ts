import type { HomePath } from '../../../shared/scan'

/**
 * A problem names a path, not a source, so a source owns everything beneath it:
 * a bundle reports an unreadable subdirectory, and a plain directory source
 * reports its own path.
 */
export const isPathOwnedBySource = (source: { readonly path: HomePath }, problemPath: HomePath): boolean =>
  problemPath === source.path || problemPath.startsWith(`${source.path}/`)
