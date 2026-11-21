/**
 * One spelling of "how old is this inventory" for every screen. A status is
 * only true as of the last scan (`docs/product/skills-ux.md`), so the sentence
 * that says when that was is derived once rather than written per view.
 */
export const describeScanAge = (completedAt: string, now: number = Date.now()): string => {
  const elapsed = now - Date.parse(completedAt)
  const minutes = Math.floor(elapsed / 60_000)
  if (!Number.isFinite(minutes) || minutes < 1) return 'just now'
  if (minutes === 1) return '1 minute ago'
  if (minutes < 60) return `${minutes} minutes ago`

  const hours = Math.floor(minutes / 60)
  return hours === 1 ? '1 hour ago' : `${hours} hours ago`
}
