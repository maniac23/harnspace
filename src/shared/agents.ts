export const AGENT_IDS = ['claude-code', 'codex', 'opencode', 'cursor', 'copilot-vscode'] as const

export type AgentId = (typeof AGENT_IDS)[number]
