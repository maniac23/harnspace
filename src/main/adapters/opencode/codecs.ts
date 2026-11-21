import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'

/**
 * OpenCode treats frontmatter `name` as a label and derives ids from paths, so
 * it requires nothing of the manifest and accepts any folder name.
 */
export const normaliseOpencodeMcp = normaliserFor('opencode')

export const readOpencodeSource = readSourceWith(
  {
    isNameRequired: false,
    isDescriptionRequired: false,
    isNameMatchedToDirectory: false,
    isNameLowercaseAndShort: false,
  },
  normaliseOpencodeMcp,
)
