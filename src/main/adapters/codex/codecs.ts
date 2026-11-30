import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'
import type { SkillRules } from '../skill-source'

/** Codex requires both frontmatter fields; the folder name is not compared. */
export const codexSkillRules: SkillRules = {
  isNameRequired: true,
  isDescriptionRequired: true,
  isNameMatchedToDirectory: false,
  isNameLowercaseAndShort: false,
}

export const normaliseCodexMcp = normaliserFor('codex')

export const readCodexSource = readSourceWith(codexSkillRules, normaliseCodexMcp)
