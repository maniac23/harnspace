import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'
import type { SkillRules } from '../skill-source'

/** Claude Code requires no frontmatter field and accepts any folder name. */
export const claudeCodeSkillRules: SkillRules = {
  isNameRequired: false,
  isDescriptionRequired: false,
  isNameMatchedToDirectory: false,
  isNameLowercaseAndShort: false,
}

export const normaliseClaudeCodeMcp = normaliserFor('claude-code')

export const readClaudeCodeSource = readSourceWith(claudeCodeSkillRules, normaliseClaudeCodeMcp)
