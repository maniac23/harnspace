import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { EVENT_LEVELS, type LogLevel } from '../../src/main/diagnostics/events'

/**
 * Events `docs/architecture/diagnostics.md` defines but this app cannot emit
 * yet. They arrive with their milestones; landing one means deleting its line
 * here, and a new row in the document fails this test until it is classified.
 */
const DEFERRED_EVENTS = [
  'scan-start',
  'scan-complete',
  'scan-cancel',
  'scan-source-error',
  'scan-problem',
  'scan-problems-truncated',
  'import-stale-generation',
  'write-previewed',
  'write-step',
  'write-committed',
  'write-failed',
  'write-unresolved',
  'journal-recovery',
  'plan-stale',
  'backup-pruned',
  'contract-violation',
  'csp-violation',
  'renderer-error',
  'diagnostic-suppressed',
] as const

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
  it('classifies every event in diagnostics.md as implemented or deferred', () => {
    const documented = documentedEvents()
    const implemented = Object.keys(EVENT_LEVELS)
    const deferred = new Set<string>(DEFERRED_EVENTS)
    const classified = [...implemented, ...deferred].sort()

    expect(documented.size).toBeGreaterThan(0)
    expect([...documented.keys()].sort()).toEqual(classified)
    expect(implemented.filter((event) => deferred.has(event))).toEqual([])
  })

  it('gives every implemented event the level the document names', () => {
    const documented = documentedEvents()

    for (const [event, level] of Object.entries(EVENT_LEVELS)) {
      expect(documented.get(event), `${event} is not in diagnostics.md`).toBe(level)
    }
  })
})
