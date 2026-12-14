import { describe, expect, it } from 'vitest'

import { problemCodeCopy, sourceProblemCodeCopy } from '../../src/renderer/src/derive/problem-copy'

/**
 * A source-level failure is about a whole file, not about one resource inside
 * it: a plugin source that will not parse is a config file's plugin list, not a
 * plugin bundle's manifest (`docs/architecture/adapters.md`, error taxonomy).
 */
describe('sourceProblemCodeCopy', () => {
  it('calls a plugin source’s parse failure the file that lists plugins, never a manifest', () => {
    const copy = sourceProblemCodeCopy('parse-error', 'plugin')

    expect(copy).toBe('The file that lists these plugins could not be parsed.')
    expect(copy).not.toContain('manifest')
  })

  it('calls an MCP source a configuration file whichever way the read failed', () => {
    expect(sourceProblemCodeCopy('source-unreadable', 'mcp')).toBe('This configuration file could not be read.')
    expect(sourceProblemCodeCopy('parse-error', 'mcp')).toBe(problemCodeCopy('parse-error', 'mcp'))
    expect(sourceProblemCodeCopy('too-large', 'mcp')).toBe(problemCodeCopy('too-large', 'mcp'))
  })

  it('falls back to the resource copy where a kind has no source-specific wording', () => {
    expect(sourceProblemCodeCopy('parse-error', 'skill')).toBe('The frontmatter could not be parsed.')
    expect(sourceProblemCodeCopy('truncated-listing', 'plugin')).toBe(problemCodeCopy('truncated-listing', 'plugin'))
    expect(sourceProblemCodeCopy('source-unreadable', 'skill')).toBe(problemCodeCopy('source-unreadable', 'skill'))
  })
})
