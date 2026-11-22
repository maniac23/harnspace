import { lstatSync, realpathSync } from 'node:fs'

import type { AdapterDescriptor } from '../../shared/adapters/types'
import type { AgentId } from '../../shared/agents'
import type { ScanResult } from '../../shared/scan'
import type { WriteReader } from '../../shared/write'
import { resolveHomePath } from '../adapters/home-path'
import { compareBytes } from '../fs/naming'
import type { HomeRoot } from '../paths'

/**
 * Who else reads the path a write is about to touch (`write-path.md`,
 * `otherReaders`). The scan is the only place that knows a neutral directory
 * fans out: the same resolved path yields an Installation per (agent, source),
 * so the pairs are read from there rather than re-derived from descriptors.
 *
 * The pair being removed is not a reader of its own deletion; every other pair
 * over the same path is, including one shadowed copy. A source that reaches the
 * path through a symlink counts too — its link is another reader of the
 * directory being deleted. Removing a symlink itself is the mirror case: only
 * pairs that read that exact link are readers, because its referent survives.
 */

export interface ReaderQuery {
  readonly scan: ScanResult | null
  readonly agentId: AgentId
  readonly sourceId: string
  readonly targetPath: string
}

const realPathOf = (path: string): string | null => {
  try {
    return realpathSync(path)
  } catch {
    return null
  }
}

const isSymlink = (path: string): boolean => {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

export const readersOf = (query: ReaderQuery): WriteReader[] => {
  // Following the target's own link would list the referent's readers, who are
  // not affected when only the link is deleted.
  const targetRealPath = isSymlink(query.targetPath) ? null : realPathOf(query.targetPath)

  const seen = new Set<string>()
  const readers: WriteReader[] = []

  for (const installation of query.scan?.installations ?? []) {
    if (installation.agentId === query.agentId && installation.sourceId === query.sourceId) continue
    if (installation.resolvedPath !== query.targetPath) {
      const installationRealPath = realPathOf(installation.resolvedPath)
      if (targetRealPath === null || installationRealPath !== targetRealPath) continue
    }

    const key = `${installation.agentId}\0${installation.sourceId}`
    if (seen.has(key)) continue
    seen.add(key)
    readers.push({ agentId: installation.agentId, sourceId: installation.sourceId })
  }

  return readers.sort(
    (left, right) => compareBytes(left.agentId, right.agentId) || compareBytes(left.sourceId, right.sourceId),
  )
}

/**
 * Who else reads the folder an install is about to create its target in. A new
 * path has no Installation of its own yet, so the scan cannot answer this; the
 * descriptors can, because a compatibility source is exactly a second pair
 * pointing at one agent's native skills folder.
 *
 * This is the install preview's "one install, several readers" sentence. A
 * symlinked folder counts when both paths resolve to the same directory.
 */
export interface FolderReaderQuery {
  readonly adapters: readonly AdapterDescriptor[]
  readonly home: HomeRoot
  readonly agentId: AgentId
  readonly sourceId: string
  readonly folderPath: string
}

export const readersOfFolder = (query: FolderReaderQuery): WriteReader[] => {
  const folderRealPath = realPathOf(query.folderPath)
  const seen = new Set<string>()
  const readers: WriteReader[] = []

  for (const descriptor of query.adapters) {
    for (const source of descriptor.sources) {
      if (source.kind !== 'skill') continue
      if (descriptor.agentId === query.agentId && source.id === query.sourceId) continue

      const resolved = resolveHomePath(query.home, source.path)
      const isSame =
        resolved === query.folderPath || (folderRealPath !== null && realPathOf(resolved) === folderRealPath)
      if (!isSame) continue

      const key = `${descriptor.agentId}\0${source.id}`
      if (seen.has(key)) continue
      seen.add(key)
      readers.push({ agentId: descriptor.agentId, sourceId: source.id })
    }
  }

  return readers.sort(
    (left, right) => compareBytes(left.agentId, right.agentId) || compareBytes(left.sourceId, right.sourceId),
  )
}
