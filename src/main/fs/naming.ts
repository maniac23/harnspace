/**
 * The few filesystem conventions every reader shares. ADR-0010 names the whole
 * junk list, and a byte-order comparator is what makes discovery results
 * identical across two scans regardless of `readdir` order.
 */

export const FINDER_JUNK: ReadonlySet<string> = new Set(['.DS_Store', 'Thumbs.db'])

export const isFinderJunk = (name: string): boolean => FINDER_JUNK.has(name)

/**
 * The write path's reserved prefix (`write-path.md`, Staging). The scan and a
 * backup both ignore any name carrying it, so a staged or swept tree can never
 * become an Installation or enter a backup.
 */
export const WRITE_ARTEFACT = '.harnspace-'

export const isWriteArtefact = (name: string): boolean => name.includes(WRITE_ARTEFACT)

export const compareBytes = (left: string, right: string): number =>
  Buffer.compare(Buffer.from(left), Buffer.from(right))
