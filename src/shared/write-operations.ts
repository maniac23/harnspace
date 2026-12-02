/**
 * The three writes Harnspace performs, in one dependency-free place. The plan,
 * the backup manifest and the renderer's copy all name the same operations; a
 * leaf module is what lets each parse them without importing the others.
 */
export const WRITE_OPERATIONS = ['install', 'remove', 'restore'] as const

export type WriteOperation = (typeof WRITE_OPERATIONS)[number]
