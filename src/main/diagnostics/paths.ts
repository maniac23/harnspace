/**
 * Paths in a log line: inside the home directory they keep their real names,
 * because the names are the diagnostic value in a file manager. Outside it they
 * become a placeholder plus the role that named them, so a snapshot never
 * carries an account name or somebody's external disk layout.
 *
 * The home root itself is never written.
 */
export const logPath = (path: string, homeRoot: string, outsideRole: string): string => {
  const home = homeRoot.endsWith('/') ? homeRoot.slice(0, -1) : homeRoot
  if (path === home) return '~'
  if (path.startsWith(`${home}/`)) return `~${path.slice(home.length)}`
  return `<outside-home> ${outsideRole}`
}
