import { readSourceWith } from '../source'

/**
 * Copilot requires both fields, a `name` equal to its folder, lowercase, and at
 * most 64 characters (`adapters.md`).
 */
export const readCopilotVscodeSource = readSourceWith({
  requiredName: true,
  requiredDescription: true,
  nameMatchesDirectory: true,
  nameLowercaseAndShort: true,
})
