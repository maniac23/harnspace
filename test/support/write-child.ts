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
 * Every path comes from `HARNSPACE_HOME`, so the child can only touch the
 * throwaway tree.
 */

const required = (value: string | undefined, name: string): string => {
  if (value === undefined || value.length === 0) throw new Error(`${name} is required`)
  return value
}

const home = createHomeRoot(required(process.env.HARNSPACE_HOME, 'HARNSPACE_HOME'))
const dataDir = required(process.env.HARNSPACE_DATA_DIR, 'HARNSPACE_DATA_DIR')
const mode = required(process.env.HARNSPACE_CHILD_MODE, 'HARNSPACE_CHILD_MODE')
const resource = required(process.env.HARNSPACE_RESOURCE, 'HARNSPACE_RESOURCE')
const targetPath = home.resolve(required(process.env.HARNSPACE_TARGET, 'HARNSPACE_TARGET'))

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
      backupId: required(process.env.HARNSPACE_BACKUP, 'HARNSPACE_BACKUP'),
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
      sourcePath: home.resolve(required(process.env.HARNSPACE_SOURCE, 'HARNSPACE_SOURCE')),
      targetPath,
      targetStatus: 'absent',
    })
    executeInstall({ ...options, plan })
  }
} finally {
  opened.db.close()
}
