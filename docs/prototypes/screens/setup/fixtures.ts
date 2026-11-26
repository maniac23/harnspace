import { AGENT_IDS, type AgentId } from '../../../../src/shared/agents'

import { AGENTS } from '../agents/fixtures'

/**
 * The five agents' descriptors come from the Agents prototype, which reads them
 * from the registry itself. Setup lists the same folders the scan will read, so
 * a copy here would be the exact drift the disclosure step exists to prevent.
 */
export { AGENTS, type AgentFixture } from '../agents/fixtures'

/** The availability the ordinary machine has: four present, Copilot absent. */
export const ORDINARY_UNAVAILABLE: readonly AgentId[] = ['copilot-vscode']

export const ORDINARY_AVAILABLE: readonly AgentId[] = AGENT_IDS.filter(
  (agentId) => !ORDINARY_UNAVAILABLE.includes(agentId),
)

/** Every available agent starts selected; a missing agent cannot be selected. */
export const ORDINARY_SELECTION: readonly AgentId[] = ORDINARY_AVAILABLE

export const agentNameOf = (agentId: AgentId): string =>
  AGENTS.find((agent) => agent.id === agentId)?.name ?? agentId
