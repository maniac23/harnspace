/**
 * The second fence around the home root. `resolveHomeRoot` refuses to guess
 * under test, so a forgotten fixture fails loudly; this makes a stray
 * real-home call inside a module that never asked for a root land in a
 * throwaway tree instead of the developer's agent directories.
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const isolationRoot = mkdtempSync(join(tmpdir(), 'agent-hub-home-'))

process.env.HOME = isolationRoot
process.env.AGENT_HUB_HOME = isolationRoot
