import { randomUUID } from 'node:crypto'

/**
 * Time-sortable ids, because retention sorts backup directory names
 * lexicographically (`backup-format.md`) and the journal orders by its own
 * `created_at`. The random suffix keeps two writes in one millisecond apart.
 */

const RANDOM_LENGTH = 12

export type WriteIdPrefix = 'jrn' | 'bkp' | 'plan'

export const createWriteId = (prefix: WriteIdPrefix, now: number = Date.now()): string =>
  `${prefix}_${now.toString(36).toUpperCase()}_${randomUUID().replaceAll('-', '').slice(0, RANDOM_LENGTH).toUpperCase()}`
