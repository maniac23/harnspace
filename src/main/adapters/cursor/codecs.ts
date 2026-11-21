import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'

/** Cursor requires both fields and a `name` equal to the skill's folder. */
export const normaliseCursorMcp = normaliserFor('cursor')

export const readCursorSource = readSourceWith(
  {
    isNameRequired: true,
    isDescriptionRequired: true,
    isNameMatchedToDirectory: true,
    isNameLowercaseAndShort: false,
  },
  normaliseCursorMcp,
)
