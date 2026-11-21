import { readSourceWith } from '../source'

/** Claude Code requires no frontmatter field and accepts any folder name. */
export const readClaudeCodeSource = readSourceWith({
  requiredName: false,
  requiredDescription: false,
  nameMatchesDirectory: false,
  nameLowercaseAndShort: false,
})
