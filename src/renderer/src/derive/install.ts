import { admits } from '../../../shared/adapters/admits'
import { nativeSkillSource } from '../../../shared/adapters/source'
import type { AdapterDescriptor } from '../../../shared/adapters/types'
import type { AgentId } from '../../../shared/agents'
import { normaliseResourceName, type HomePath, type ScanResult } from '../../../shared/scan'

/**
 * The agents a skill can be installed into, derived from the registry's
 * capabilities (`adapters.md`, capability → affordance) and the last scan's
 * availability. There is deliberately no default: the first choice is the
 * target agent, because it decides which folder receives the files.
 */
export interface InstallTarget {
  readonly agentId: AgentId
  readonly name: string
  /** The agent's one native skill source — the install target (`adapters.md`). */
  readonly sourceId: string
  readonly path: HomePath
  /**
   * False when the last scan saw the agent's root absent, and also when no
   * completed scan observed it: no observation is not evidence of availability.
   */
  readonly isAvailable: boolean
}

export const deriveInstallTargets = (
  adapters: readonly AdapterDescriptor[],
  scan: ScanResult | null,
): InstallTarget[] => {
  const targets: InstallTarget[] = []

  for (const descriptor of adapters) {
    if (!admits(descriptor.capabilities, 'install-skill')) continue
    const source = nativeSkillSource(descriptor)
    if (source === undefined) continue

    const observation = scan?.agents.find((agent) => agent.agentId === descriptor.agentId)
    targets.push({
      agentId: descriptor.agentId,
      name: descriptor.displayName,
      sourceId: source.id,
      path: source.path,
      isAvailable: observation?.available ?? false,
    })
  }

  return targets
}

/**
 * The agents an existing Installation can be copied into (`skills-ux.md`,
 * Install): every writable target whose agent does not already hold the skill
 * for any of its sources. Offering an agent that has a live copy would only
 * shadow one of the two, so the menu item is hidden rather than shown blocked.
 */
export const deriveCopyTargets = (
  adapters: readonly AdapterDescriptor[],
  scan: ScanResult | null,
  skillKey: string,
): InstallTarget[] => {
  const targets = deriveInstallTargets(adapters, scan)
  if (scan === null) return targets

  return targets.filter(
    (target) =>
      !scan.installations.some(
        (installation) =>
          installation.kind === 'skill' &&
          installation.agentId === target.agentId &&
          normaliseResourceName(installation.name) === skillKey,
      ),
  )
}
