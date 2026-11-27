export const AGENT_IDS = ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'] as const

export type AgentId = (typeof AGENT_IDS)[number]

/** Registry order is the one display and sorting order; a second copy would drift. */
export const agentRank = (agentId: AgentId): number => AGENT_IDS.indexOf(agentId)

/**
 * The table header's one-line spelling. Agent names wrap at five columns, so
 * the visible header is short while the full name stays the accessible name
 * (`mcp-ux.md`).
 */
export const AGENT_SHORT_NAMES: Readonly<Record<AgentId, string>> = {
  'claude-code': 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  cursor: 'Cursor',
  'copilot-vscode': 'Copilot',
}
