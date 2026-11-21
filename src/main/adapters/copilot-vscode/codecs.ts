import { normaliserFor } from '../mcp-normaliser'
import { readSourceWith } from '../source'

/**
 * Copilot requires both fields, a `name` equal to its folder, lowercase, and at
 * most 64 characters (`adapters.md`).
 */
export const normaliseCopilotVscodeMcp = normaliserFor('copilot-vscode')

export const readCopilotVscodeSource = readSourceWith(
  {
    isNameRequired: true,
    isDescriptionRequired: true,
    isNameMatchedToDirectory: true,
    isNameLowercaseAndShort: true,
  },
  normaliseCopilotVscodeMcp,
)
