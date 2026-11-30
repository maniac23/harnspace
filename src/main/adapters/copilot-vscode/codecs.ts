import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'
import type { SkillRules } from '../skill-source'

/**
 * Copilot requires both fields, a `name` equal to its folder, lowercase, and at
 * most 64 characters (`adapters.md`).
 */
export const copilotVscodeSkillRules: SkillRules = {
  isNameRequired: true,
  isDescriptionRequired: true,
  isNameMatchedToDirectory: true,
  isNameLowercaseAndShort: true,
}

export const normaliseCopilotVscodeMcp = normaliserFor('copilot-vscode')

export const readCopilotVscodeSource = readSourceWith(copilotVscodeSkillRules, normaliseCopilotVscodeMcp)
