import { admits } from '../../../shared/adapters/admits'
import { nativeSkillSource } from '../../../shared/adapters/source'
import type { AdapterDescriptor } from '../../../shared/adapters/types'
import type { AgentId } from '../../../shared/agents'
import type { AgentAvailability } from '../../../shared/ipc/state'
import { normaliseResourceName, type HomePath, type ScanResult } from '../../../shared/scan'

/**
 * The agents a skill can be installed into, derived from the registry's
 * capabilities (`adapters.md`, capability → affordance) and the live folder
 * facts in `AppState.availability`. There is deliberately no default: the first
 * choice is the target agent, because it decides which folder receives the
 * files.
 */
export interface InstallTarget {
  readonly agentId: AgentId
  readonly name: string
  /** The agent's one native skill source — the install target (`adapters.md`). */
  readonly sourceId: string
  readonly path: HomePath
  /**
   * False when the live probe found no root folder, and also when the state
   * carried no fact for the agent. Installing into a directory that is not
   * there is never offered.
   */
  readonly isAvailable: boolean
}

export const deriveInstallTargets = (
  adapters: readonly AdapterDescriptor[],
  availability: readonly AgentAvailability[],
): InstallTarget[] => {
  const targets: InstallTarget[] = []
  const facts = new Map(availability.map((fact) => [fact.agentId, fact.isAvailable]))

  for (const descriptor of adapters) {
    if (!admits(descriptor.capabilities, 'install-skill')) continue
    const source = nativeSkillSource(descriptor)
    if (source === undefined) continue

    targets.push({
      agentId: descriptor.agentId,
      name: descriptor.displayName,
      sourceId: source.id,
      path: source.path,
      isAvailable: facts.get(descriptor.agentId) === true,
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
  availability: readonly AgentAvailability[],
  skillKey: string,
): InstallTarget[] => {
  const targets = deriveInstallTargets(adapters, availability)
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
