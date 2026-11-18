/**
 * Guard for a file written by a newer app. Drizzle cannot detect this case:
 * an older app sees the newer ledger's newest `created_at`, concludes every
 * migration it knows is applied, and queries a schema it does not understand.
 * `PRAGMA user_version` is the only signal, which is why we write it ourselves.
 *
 * This constant must equal the number of entries in `drizzle/meta/_journal.json`;
 * `test/unit/database.test.ts` asserts that, because the one way the guard rots
 * is a migration landing without this moving.
 */
export const SCHEMA_VERSION = 1
