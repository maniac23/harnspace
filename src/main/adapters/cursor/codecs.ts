import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'
import type { SkillRules } from '../skill-source'

/** Cursor requires both fields and a `name` equal to the skill's folder. */
export const cursorSkillRules: SkillRules = {
  isNameRequired: true,
  isDescriptionRequired: true,
  isNameMatchedToDirectory: true,
  isNameLowercaseAndShort: false,
}

export const normaliseCursorMcp = normaliserFor('cursor')

export const readCursorSource = readSourceWith(cursorSkillRules, normaliseCursorMcp)
