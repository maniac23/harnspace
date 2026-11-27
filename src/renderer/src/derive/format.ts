/** One spelling of a byte count, shared by the detail's file list and a preview. */
export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * The one date spelling the detail panes share: a scan's ISO value formatted
 * for reading, with the raw value kept rather than a relative time invented
 * (`docs/design/DESIGN.md`).
 */
export const formatScanDate = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
