import { readSourceWith } from '../source'

/** Codex requires both frontmatter fields; the folder name is not compared. */
export const readCodexSource = readSourceWith({
  requiredName: true,
  requiredDescription: true,
  nameMatchesDirectory: false,
  nameLowercaseAndShort: false,
})
