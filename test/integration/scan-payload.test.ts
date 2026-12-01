import type { Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { importScan } from '../../src/main/db/importer'
import { scan } from '../../src/main/scan/scan'
import { createCompositionFixture, logEvents, TRUSTED_SENDER } from '../support/composition'
import { createFixtureHome, type FixtureHome } from '../support/fixture-home'

/**
 * `data.md`'s stored-scan contract at the read side: a row whose payload no
 * longer parses, or no longer matches `ScanResultSchema`, is cleared and named
 * by issue path. It never renders as a partial scan, and the next state read
 * reports no scan rather than an invented empty one.
 */

const fixtures: FixtureHome[] = []

const fixtureHome = (): FixtureHome => {
  const home = createFixtureHome()
  home.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\ndescription: Ship a release.\n---\n')
  fixtures.push(home)
  return home
}

const corruptWith = (db: Database, payload: string): void => {
  db.prepare('UPDATE last_scan SET payload = ? WHERE id = 1').run(payload)
}

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose()
})

describe('a corrupted stored scan', () => {
  it('refuses an unparseable payload, logs its path and reads as no scan', async () => {
    const home = fixtureHome()
    const composition = createCompositionFixture('agent-hub-scan-payload-', {
      home,
      setupCompleted: false,
    })
    const { db, invoke } = composition.open()

    importScan(
      db,
      scan({
        home: home.home,
        selection: ['claude-code'],
        baseline: [],
        generation: 1,
        now: () => new Date('2026-11-21T10:00:00.000Z'),
      }),
    )

    const before = await invoke('app:state', undefined, TRUSTED_SENDER)
    expect(before.ok && before.data.scan?.generation).toBe(1)

    corruptWith(db, '{')

    const after = await invoke('app:state', undefined, TRUSTED_SENDER)

    if (!after.ok) throw new Error(`app:state refused: ${after.error.code}`)
    expect(after.data.scan).toBeNull()
    expect(after.data.lastScanOutcome).toBeNull()
    expect(db.prepare('SELECT payload FROM last_scan WHERE id = 1').get()).toBeUndefined()

    const invalid = logEvents(composition.logFile).filter((event) => event.event === 'state-invalid')
    expect(invalid).toHaveLength(1)
    expect(invalid[0]).toMatchObject({ level: 'error', issues: ['payload'] })

    composition.dispose()
  })

  it('refuses a payload that parses but fails the scan schema', async () => {
    const home = fixtureHome()
    const composition = createCompositionFixture('agent-hub-scan-payload-', {
      home,
      setupCompleted: false,
    })
    const { db, invoke } = composition.open()

    importScan(
      db,
      scan({
        home: home.home,
        selection: ['claude-code'],
        baseline: [],
        generation: 1,
        now: () => new Date('2026-11-21T10:00:00.000Z'),
      }),
    )
    corruptWith(db, '{"generation":1}')

    const after = await invoke('app:state', undefined, TRUSTED_SENDER)

    if (!after.ok) throw new Error(`app:state refused: ${after.error.code}`)
    expect(after.data.scan).toBeNull()
    expect(db.prepare('SELECT payload FROM last_scan WHERE id = 1').get()).toBeUndefined()

    const [invalid] = logEvents(composition.logFile).filter((event) => event.event === 'state-invalid')
    expect(invalid?.level).toBe('error')
    expect(invalid?.issues).not.toHaveLength(0)

    composition.dispose()
  })
})
