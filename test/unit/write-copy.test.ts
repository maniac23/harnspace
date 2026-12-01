import { describe, expect, it } from 'vitest'

import { CONFLICT_CODES } from '../../src/shared/write'
import { CONFLICT_COPY, shortTreeHash } from '../../src/renderer/src/derive/write-copy'

/**
 * `ipc.md`'s conflict table: the sheet renders the code's sentence, so every
 * code the planner can emit needs copy. The map is typed over the union; this
 * guards the value side, where an empty string would render a blank reason.
 */
describe('the preview’s conflict copy', () => {
  it.each(CONFLICT_CODES)('labels %s', (code) => {
    expect(CONFLICT_COPY[code].trim()).not.toBe('')
  })
})

describe('the verified tree hash', () => {
  it('keeps the prefix and shortens only a digest longer than the preview', () => {
    expect(shortTreeHash(`sha256:${'a'.repeat(64)}`)).toBe(`sha256:${'a'.repeat(12)}…`)
    expect(shortTreeHash('sha256:short')).toBe('sha256:short')
  })
})
