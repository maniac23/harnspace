import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { EVENT_LEVELS, type LogLevel } from '../../src/main/diagnostics/events'

const documentedEvents = (): Map<string, LogLevel> => {
  const document = readFileSync(join(process.cwd(), 'docs/architecture/diagnostics.md'), 'utf8')
  const events = new Map<string, LogLevel>()

  for (const line of document.split('\n')) {
    const match = /^\|\s*`([^`]+)`\s*\|\s*(info|warn|error)\s*\|/.exec(line)
    if (match === null) continue
    const [, event, level] = match
    if (event === undefined || level === undefined) continue
    events.set(event, level as LogLevel)
  }

  return events
}

describe('the closed log catalogue', () => {
  it('implements exactly the events diagnostics.md catalogues', () => {
    const documented = documentedEvents()
    const implemented = Object.keys(EVENT_LEVELS).sort()

    expect(documented.size).toBeGreaterThan(0)
    expect([...documented.keys()].sort()).toEqual(implemented)
  })

  it('gives every implemented event the level the document names', () => {
    const documented = documentedEvents()

    for (const [event, level] of Object.entries(EVENT_LEVELS)) {
      expect(documented.get(event), `${event} is not in diagnostics.md`).toBe(level)
    }
  })
})
