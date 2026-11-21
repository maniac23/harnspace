import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'

/** Codex requires both frontmatter fields; the folder name is not compared. */
export const normaliseCodexMcp = normaliserFor('codex')

export const readCodexSource = readSourceWith(
  {
    isNameRequired: true,
    isDescriptionRequired: true,
    isNameMatchedToDirectory: false,
    isNameLowercaseAndShort: false,
  },
  normaliseCodexMcp,
)
