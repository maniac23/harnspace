import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'

import { admits } from '../../shared/adapters/admits'
import { nativeSkillSource } from '../../shared/adapters/source'
import type { AdapterDescriptor } from '../../shared/adapters/types'
import type { AgentId } from '../../shared/agents'
import { normaliseResourceName, type Installation, type ScanResult } from '../../shared/scan'
import type { PreviewInstallInput, PreviewOutcome } from '../../shared/write'
import { resolveHomePath } from '../adapters/home-path'
import { IpcRefusal } from '../ipc/refusal'
import type { HomeRoot } from '../paths'
import type { Caps } from '../scan/caps'
import { planInstall } from './plan'
import type { PlanStore } from './plan-store'
import { readersOfFolder } from './readers'

/**
 * Building the plan a preview shows (`write-path.md`, The write plan). Main
 * owns the directory picker: `previewInstall` without `from` opens it inside
 * the call, so no path crosses the bridge in either direction (`ipc.md`).
 *
 * Producing a plan reads the filesystem only. The plan is stored under a
 * single-use id and execution consumes it unchanged.
 */

export interface PreviewServiceOptions {
  readonly home: HomeRoot
  readonly adapters: readonly AdapterDescriptor[]
  readonly readScan: () => ScanResult | null
  readonly plans: PlanStore
  /** `dialog.showOpenDialog` in the app; a spy or a fixed path in a test. */
  readonly pickDirectory: () => Promise<string | null>
  /** The scan's limits, so a plan over one warns before anything is written. */
  readonly caps?: Caps
}

export interface PreviewService {
  install(input: PreviewInstallInput): Promise<PreviewOutcome>
}

const adapterOf = (adapters: readonly AdapterDescriptor[], agentId: AgentId): AdapterDescriptor | undefined =>
  adapters.find((adapter) => adapter.agentId === agentId)

const findInstallation = (scan: ScanResult | null, ref: PreviewInstallInput['from']): Installation | null => {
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
      otherReaders: readersOfFolder({
        adapters: options.adapters,
        home: options.home,
        agentId: adapter.agentId,
        sourceId: source.id,
        folderPath: targetFolder,
      }),
      isAgentAvailable: adapter.rootPath.some((path) => existsSync(resolveHomePath(options.home, path))),
      ...(options.caps === undefined ? {} : { caps: options.caps }),
    })

    return { kind: 'planned', ...options.plans.keep(plan) }
  }

  return { install }
}
