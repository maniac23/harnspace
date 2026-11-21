import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'

/** Claude Code requires no frontmatter field and accepts any folder name. */
export const normaliseClaudeCodeMcp = normaliserFor('claude-code')

export const readClaudeCodeSource = readSourceWith(
  {
    isNameRequired: false,
    isDescriptionRequired: false,
    isNameMatchedToDirectory: false,
    isNameLowercaseAndShort: false,
  },
  normaliseClaudeCodeMcp,
)
