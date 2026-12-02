import { basename, join } from 'node:path'

import { admits } from '../../shared/adapters/admits'
import { nativeSkillSource } from '../../shared/adapters/source'
import type { AdapterDescriptor } from '../../shared/adapters/types'
import type { AgentId } from '../../shared/agents'
import type { InstallationRef } from '../../shared/ipc/state'
import { normaliseResourceName, type Installation, type ScanResult } from '../../shared/scan'
import type {
  PlanOrigin,
  PreviewInstallInput,
  PreviewOutcome,
  PreviewRemoveInput,
  PreviewRestoreInput,
  WritePlan,
} from '../../shared/write'
import { isAgentAvailable } from '../adapters/availability'
import { resolveHomePath } from '../adapters/home-path'
import type { LogSink } from '../diagnostics/log'
import { IpcRefusal } from '../ipc/refusal'
import type { HomeRoot } from '../paths'
import type { Caps } from '../scan/caps'
import { readBackupManifest, resolveBackupDirectory } from './backup'
import { planInstall, planRemove, planRestore } from './plan'
import type { PlanStore } from './plan-store'
import { resolveStoredPath } from './paths'
import { readersOf } from './readers'

/**
 * Building the plan a preview shows (`write-path.md`, The write plan). Main
 * owns the directory picker: `previewInstall` without `from` opens it inside
 * the call, so no path crosses the bridge in either direction (`ipc.md`). A
 * remove resolves its tree from the last scan, because the renderer names an
 * Installation and never a path.
 *
 * Producing a plan reads the filesystem only. The plan is stored under a
 * single-use id and execution consumes it unchanged.
 */

export interface PreviewServiceOptions {
  readonly home: HomeRoot
  /** Where backups live; a restore's source and its own undo. */
  readonly backupsRoot: string
  readonly adapters: readonly AdapterDescriptor[]
  readonly readScan: () => ScanResult | null
  readonly plans: PlanStore
  /** Counts and conflict codes only; the plan's paths never reach the log. */
  readonly log: LogSink
  /** `dialog.showOpenDialog` in the app; a spy or a fixed path in a test. */
  readonly pickDirectory: () => Promise<string | null>
  /** The scan's limits, so a plan over one warns before anything is written. */
  readonly caps?: Caps
  /**
   * The managed record's Origin for the row being removed, if any. The scan
   * drops a Broken row's record, so the preview asks the baseline rather than
   * inferring "Harnspace made this" from the status. Required: a preview that
   * forgets to look would credit another tool for Harnspace's own files.
   */
  readonly readManagedOrigin: (agentId: AgentId, targetPath: string) => PlanOrigin | undefined
}

export interface PreviewService {
  install(input: PreviewInstallInput): Promise<PreviewOutcome>
  remove(input: PreviewRemoveInput): Promise<PreviewOutcome>
  restore(input: PreviewRestoreInput): Promise<PreviewOutcome>
}

const adapterOf = (adapters: readonly AdapterDescriptor[], agentId: AgentId): AdapterDescriptor | undefined =>
  adapters.find((adapter) => adapter.agentId === agentId)

const findInstallation = (scan: ScanResult | null, ref: InstallationRef | undefined): Installation | null => {
  if (ref === undefined) return null
  const wanted = normaliseResourceName(ref.resourceName)
  return (
    scan?.installations.find(
      (installation) =>
        installation.kind === 'skill' &&
        installation.agentId === ref.agentId &&
        installation.sourceId === ref.sourceId &&
        normaliseResourceName(installation.name) === wanted,
    ) ?? null
  )
}

const targetStatusOf = (scan: ScanResult | null, targetPath: string) =>
  scan?.installations.find((installation) => installation.resolvedPath === targetPath)?.status ?? 'absent'

/**
 * A directory name that would climb out of the skill folder is not a name this
 * app installs under. `basename` already removes separators; this rejects the
 * two relative names it can still return.
 */
const isUsableName = (name: string): boolean => name !== '' && name !== '.' && name !== '..'

export const createPreviewService = (options: PreviewServiceOptions): PreviewService => {
  const keep = (plan: WritePlan): PreviewOutcome => {
    const stored = options.plans.keep(plan)
    options.log.emit('write-previewed', {
      planId: stored.planId,
      operation: plan.kind,
      agent: plan.agentId,
      source: plan.sourceId,
      resourceName: plan.resourceName,
      fileCount: plan.fileCount,
      bytes: plan.totalBytes,
      conflicts: plan.conflicts.map((conflict) => conflict.code),
    })
    return { kind: 'planned', ...stored }
  }

  const install = async (input: PreviewInstallInput): Promise<PreviewOutcome> => {
    const adapter = adapterOf(options.adapters, input.agentId)
    if (adapter === undefined || !admits(adapter.capabilities, 'install-skill')) {
      throw new IpcRefusal('not-permitted')
    }

    const source = nativeSkillSource(adapter)
    if (source === undefined) throw new IpcRefusal('not-permitted')

    const scan = options.readScan()
    let sourcePath: string
    let resourceName: string

    if (input.from !== undefined) {
      // The variant copies the Installation's own directory, never the origin
      // the managed record remembers (`skills-ux.md`, Install).
      const installation = findInstallation(scan, input.from)
      if (installation === null) throw new IpcRefusal('not-found')
      sourcePath = installation.resolvedPath
      resourceName = installation.name
    } else {
      const chosen = await options.pickDirectory()
      if (chosen === null) return { kind: 'cancelled' }
      sourcePath = chosen
      resourceName = basename(chosen)
    }

    const targetName = basename(sourcePath)
    if (!isUsableName(resourceName) || !isUsableName(targetName)) throw new IpcRefusal('not-permitted')

    const targetFolder = resolveHomePath(options.home, source.path)
    const targetPath = join(targetFolder, targetName)

    const plan = planInstall({
      home: options.home,
      agentId: adapter.agentId,
      sourceId: source.id,
      resourceName,
      sourcePath,
      targetPath,
      targetStatus: targetStatusOf(scan, targetPath),
      otherReaders: readersOf({
        adapters: options.adapters,
        home: options.home,
        agentId: adapter.agentId,
        sourceId: source.id,
        targetPath,
      }),
      isAgentAvailable: isAgentAvailable(adapter, options.home),
      ...(options.caps === undefined ? {} : { caps: options.caps }),
    })

    return keep(plan)
  }

  /**
   * A remove preview is the plan the sheet shows: the tree the last scan
   * resolves the identity to, its hash, and every other pair that reads it.
   * The pair's own capability decides whether the write is allowed at all —
   * a read-only agent's Installation is `not-permitted`, exactly as installing
   * into one is (`ipc.md`).
   */
  const remove = async (input: PreviewRemoveInput): Promise<PreviewOutcome> => {
    const adapter = adapterOf(options.adapters, input.agentId)
    if (adapter === undefined || !admits(adapter.capabilities, 'remove-skill')) {
      throw new IpcRefusal('not-permitted')
    }

    const scan = options.readScan()
    const installation = findInstallation(scan, input)
    if (installation === null) throw new IpcRefusal('not-found')

    const origin = options.readManagedOrigin(installation.agentId, installation.resolvedPath)
    const plan = planRemove({
      home: options.home,
      agentId: installation.agentId,
      sourceId: installation.sourceId,
      resourceName: installation.name,
      targetPath: installation.resolvedPath,
      targetStatus: installation.status,
      otherReaders: readersOf({
        adapters: options.adapters,
        home: options.home,
        agentId: installation.agentId,
        sourceId: installation.sourceId,
        targetPath: installation.resolvedPath,
      }),
      ...(origin === undefined ? {} : { origin }),
    })

    return keep(plan)
  }

  /**
   * A restore preview is the backup's own identity and the target it will land
   * on. The manifest is read for that identity and for the readers of the path;
   * `planRestore` then verifies all three levels, so a corrupt backup becomes a
   * blocked plan rather than a write. A manifest that cannot be read at all has
   * no identity to plan against, so it is refused — the list already shows it
   * as unusable with Delete and Reveal as its only actions.
   */
  const restore = async (input: PreviewRestoreInput): Promise<PreviewOutcome> => {
    if (resolveBackupDirectory(options.backupsRoot, input.backupId) === null) throw new IpcRefusal('not-found')

    const manifest = readBackupManifest(options.backupsRoot, input.backupId)
    if (manifest === null) throw new IpcRefusal('not-permitted')

    const scan = options.readScan()
    const targetPath = resolveStoredPath(options.home, manifest.targetPath)
    const planned = planRestore({
      home: options.home,
      backupsRoot: options.backupsRoot,
      backupId: input.backupId,
      targetStatus: targetStatusOf(scan, targetPath),
      otherReaders: readersOf({
        adapters: options.adapters,
        home: options.home,
        agentId: manifest.agentId,
        sourceId: manifest.sourceId,
        targetPath,
      }),
    })
    if (planned.kind === 'unusable') throw new IpcRefusal('not-permitted')

    return keep(planned.plan)
  }

  return { install, remove, restore }
}
