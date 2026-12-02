/**
 * The second fence around the home root. `resolveHomeRoot` refuses to guess
 * under test and there is no fallback, so a module that forgot to take a root
 * fails loudly; this points the environment's own home at a throwaway tree so
 * a stray real-home call lands there instead of the developer's agent
 * directories. It deliberately does *not* set `HARNSPACE_HOME`: that would
 * turn the loud failure back into a silent shared tree.
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.HOME = mkdtempSync(join(tmpdir(), 'harnspace-home-'))
