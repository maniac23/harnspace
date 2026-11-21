import { readSourceWith } from '../source'

/** Cursor requires both fields and a `name` equal to the skill's folder. */
export const readCursorSource = readSourceWith({
  requiredName: true,
  requiredDescription: true,
  nameMatchesDirectory: true,
  nameLowercaseAndShort: false,
})
