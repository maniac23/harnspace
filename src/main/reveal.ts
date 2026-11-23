import { existsSync } from 'node:fs'
import { dirname } from 'node:path'

import type { RevealTarget } from '../shared/ipc/state'
import { normaliseResourceName, type ScanResult } from '../shared/scan'
import { resolveHomePath } from './adapters/home-path'
import { adapters } from './adapters/registry'
import type { HomeRoot } from './paths'
import { resolveBackupDirectory } from './write/backup'

/**
 * `RevealTarget` → one existing absolute path, or null for `not-found`
 * (`docs/architecture/ipc.md`). The renderer never sends a path, so this is
 * the only place an identity becomes one.
 *
 * A source that does not exist is not a missing identity: the user is looking
 * at an empty state whose whole point is that the folder was never created.
 * Its nearest existing ancestor is revealed instead, which is the folder where
 * the user would create it and is still inside the injected home root.
 */

export interface RevealContext {
  readonly home: HomeRoot
  readonly scan: () => ScanResult | null
  /** Where backups live; a failed write names one and Reveal is its way out. */
  readonly backupsRoot?: string
}

const nearestExisting = (absolute: string, home: HomeRoot): string | null => {
  let candidate = absolute
  while (!existsSync(candidate)) {
    if (candidate === home.root) return null
    const parent = dirname(candidate)
    if (parent === candidate || !home.isWithin(parent)) return null
    candidate = parent
  }
  return candidate
}

const sourcePath = (target: Extract<RevealTarget, { kind: 'source' }>, home: HomeRoot): string | null => {
  for (const adapter of adapters) {
    if (adapter.descriptor.agentId !== target.agentId) continue
    const source = adapter.descriptor.sources.find((candidate) => candidate.id === target.sourceId)
    if (source === undefined) continue
    return nearestExisting(resolveHomePath(home, source.path), home)
  }
  return null
}

const installationPath = (
  target: Extract<RevealTarget, { kind: 'installation' }>,
  current: ScanResult | null,
): string | null => {
  const installation = current?.installations.find(
    (candidate) =>
      candidate.agentId === target.agentId &&
      candidate.sourceId === target.sourceId &&
      normaliseResourceName(candidate.name) === normaliseResourceName(target.resourceName),
  )
  if (installation === undefined || !existsSync(installation.resolvedPath)) return null
  return installation.resolvedPath
}

export const resolveRevealPath = (target: RevealTarget, context: RevealContext): string | null => {
  switch (target.kind) {
    case 'installation':
      return installationPath(target, context.scan())
    case 'source':
      return sourcePath(target, context.home)
    case 'backup': {
      // A backup is its own directory with a manifest, not an index row. A
      // failed write names one in its outcome, and Reveal is the escape hatch.
      // A `.tmp-` directory is an unfinished copy and is not a backup.
      if (context.backupsRoot === undefined) return null
      return resolveBackupDirectory(context.backupsRoot, target.backupId)
    }
  }
}
