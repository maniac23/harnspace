import { lstatSync, realpathSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'

import type { AdapterDescriptor } from '../../shared/adapters/types'
import type { AgentId } from '../../shared/agents'
import type { WriteReader } from '../../shared/write'
import { isAgentAvailable } from '../adapters/availability'
import { resolveHomePath } from '../adapters/home-path'
import { MAX_SKILL_NESTING } from '../adapters/skill-source'
import { compareBytes } from '../fs/naming'
import type { HomeRoot } from '../paths'

/**
 * Who else reads the path a write is about to touch (`write-path.md`, Other
 * readers). This is one model for install, remove and restore: it walks every
 * descriptor's skill sources, never a scan, so a reader whose agent is
 * deselected still appears.
 *
 * A source reads a skill directory when that directory is its own direct child
 * (or anywhere below a `flat-or-nested` source). Comparing real paths keeps a
 * source that reaches the path through a symlink counted. Removing a symlink
 * itself is the mirror case: only pairs that read that exact link are readers,
 * because its referent survives.
 *
 * Availability is a filesystem fact, not a scan fact: a pair whose agent has no
 * root directory is a potential reader, named but not presented as current.
 */

export interface ReaderQuery {
  readonly adapters: readonly AdapterDescriptor[]
  readonly home: HomeRoot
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

/** A path's parent resolved, with its own name kept literal. */
const resolveParent = (path: string): string => {
  const parent = realPathOf(dirname(path))
  return parent === null ? path : join(parent, basename(path))
}

/**
 * A path for comparison. An install target does not exist yet, so a failed
 * real path falls back to resolving the parent and keeping the new name. A
 * target that is itself a symlink is never followed: its readers are the pairs
 * that read the link, not the pairs that read its referent.
 */
const comparablePath = (path: string, isLink: boolean): string => {
  if (isLink) return resolveParent(path)
  return realPathOf(path) ?? resolveParent(path)
}

/** How many directory levels below the root a path sits, or -1 when outside. */
const depthBelow = (path: string, root: string): number => {
  if (path === root) return 0
  if (!path.startsWith(`${root}${sep}`)) return -1
  return path.slice(root.length + 1).split(sep).length
}

export const readersOf = (query: ReaderQuery): WriteReader[] => {
  const isTargetLink = isSymlink(query.targetPath)
  const target = comparablePath(query.targetPath, isTargetLink)

  const seen = new Set<string>()
  const readers: WriteReader[] = []

  for (const descriptor of query.adapters) {
    const availability = isAgentAvailable(descriptor, query.home) ? 'available' : 'potential'

    for (const source of descriptor.sources) {
      if (source.kind !== 'skill') continue
      if (descriptor.agentId === query.agentId && source.id === query.sourceId) continue

      const sourceRoot = resolveHomePath(query.home, source.path)
      const depth = source.layout === 'flat-or-nested' ? depthBelow(target, comparablePath(sourceRoot, false)) : -1
      const isRead =
        source.layout === 'flat-or-nested'
          ? depth >= 1 && depth <= MAX_SKILL_NESTING
          : comparablePath(join(sourceRoot, basename(query.targetPath)), isTargetLink) === target
      if (!isRead) continue

      const key = `${descriptor.agentId}\0${source.id}`
      if (seen.has(key)) continue
      seen.add(key)
      readers.push({ agentId: descriptor.agentId, sourceId: source.id, availability })
    }
  }

  return readers.sort(
    (left, right) => compareBytes(left.agentId, right.agentId) || compareBytes(left.sourceId, right.sourceId),
  )
}
