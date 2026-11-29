/**
 * The mechanical-check seams, driven by `test/unit/check-structure.test.ts`.
 * The script itself is plain ESM; this is the one place its shape is stated for
 * the type checker, so keep it in step with `scripts/check-structure.mjs`.
 */
export declare const findClassAttributeFailures: (root: string) => string[]
export declare const findDesignValueFailures: (source: string) => string[]
