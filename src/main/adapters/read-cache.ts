/**
 * One scan's memo. Several agents read the same source, so a directory walk,
 * a manifest parse or a config file read happens once per (resolved path,
 * slice) and is shared; nothing survives the scan, because a scan is one pass.
 */

export interface ReadCache {
  read<T>(key: string, compute: () => T): T
}

export const createReadCache = (): ReadCache => {
  const values = new Map<string, unknown>()

  return {
    read: <T>(key: string, compute: () => T): T => {
      if (values.has(key)) return values.get(key) as T
      const value = compute()
      values.set(key, value)
      return value
    },
  }
}
