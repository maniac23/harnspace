export const AGENT_IDS = ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'] as const

export type AgentId = (typeof AGENT_IDS)[number]

/** Registry order is the one display and sorting order; a second copy would drift. */
export const agentRank = (agentId: AgentId): number => AGENT_IDS.indexOf(agentId)
