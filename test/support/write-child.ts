import { join } from 'node:path'

import { openIndexDatabase } from '../../src/main/db/database'
import { createHomeRoot } from '../../src/main/paths'
import { createEnvAbortHook } from '../../src/main/write/abort'
import { executeInstall } from '../../src/main/write/install'
import { planInstall, planRemove, planRestore } from '../../src/main/write/plan'
import { executeRemove } from '../../src/main/write/remove'
import { executeRestore } from '../../src/main/write/restore'

/**
 * The kill harness's child process. It is a plain Node entry run through `tsx`
 * so the write path executes outside Vitest and can be stopped by a signal
 * rather than by mocking. One operation per launch, named by the environment.
 * Every path comes from `AGENT_HUB_HOME`, so the child can only touch the
 * throwaway tree.
 */

const required = (value: string | undefined, name: string): string => {
  if (value === undefined || value.length === 0) throw new Error(`${name} is required`)
  return value
}

const home = createHomeRoot(required(process.env.AGENT_HUB_HOME, 'AGENT_HUB_HOME'))
const dataDir = required(process.env.AGENT_HUB_DATA_DIR, 'AGENT_HUB_DATA_DIR')
const mode = required(process.env.AGENT_HUB_CHILD_MODE, 'AGENT_HUB_CHILD_MODE')
const resource = required(process.env.AGENT_HUB_RESOURCE, 'AGENT_HUB_RESOURCE')
const targetPath = home.resolve(required(process.env.AGENT_HUB_TARGET, 'AGENT_HUB_TARGET'))

const opened = openIndexDatabase({
  file: join(dataDir, 'index.sqlite'),
  migrationsFolder: join(process.cwd(), 'drizzle'),
})
if (opened.kind !== 'ready') throw new Error(`the fixture index did not open: ${opened.kind}`)

try {
  const options = {
    db: opened.db,
    home,
    backupsRoot: join(dataDir, 'backups'),
    abort: createEnvAbortHook(),
  }

  if (mode === 'restore') {
    const restore = planRestore({
      home,
      backupsRoot: options.backupsRoot,
      backupId: required(process.env.AGENT_HUB_BACKUP, 'AGENT_HUB_BACKUP'),
      targetStatus: 'absent',
    })
    if (restore.kind !== 'plan') throw new Error(`the fixture backup was unusable: ${restore.conflicts[0]?.code}`)
    executeRestore({ ...options, plan: restore.plan })
  } else if (mode === 'remove') {
    const plan = planRemove({
      home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: resource,
      targetPath,
      targetStatus: 'detected',
      otherReaders: [],
    })
    executeRemove({ ...options, plan })
  } else {
    const plan = planInstall({
      home,
      agentId: 'opencode',
      sourceId: 'skills-native',
      resourceName: resource,
      sourcePath: home.resolve(required(process.env.AGENT_HUB_SOURCE, 'AGENT_HUB_SOURCE')),
      targetPath,
      targetStatus: 'absent',
    })
    executeInstall({ ...options, plan })
  }
} finally {
  opened.db.close()
}
