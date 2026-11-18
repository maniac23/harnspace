import type { HomeRoot } from '../paths'

/**
 * Paths in a log line: inside the home directory they keep their real names,
 * because the names are the diagnostic value in a file manager. Outside it they
 * become a placeholder plus the role that named them, so a snapshot never
 * carries an account name or somebody's external disk layout.
 *
 * The home root itself is never written.
 */
export const logPath = (path: string, home: HomeRoot, outsideRole: string): string => {
  if (path === home.root) return '~'
  if (home.isWithin(path)) return `~${path.slice(home.root.length)}`
  return `<outside-home> ${outsideRole}`
}
