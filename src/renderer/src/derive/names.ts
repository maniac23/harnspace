/**
 * Joins display names for a sentence: `A`, `A and B`, `A, B and C`. Shared so
 * Settings' derived hints do not each invent their own list punctuation.
 */
export const joinNames = (names: readonly string[]): string => {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0] ?? ''

  const last = names[names.length - 1] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${last}`
}
