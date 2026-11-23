import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type {
  ConflictCode,
  InstallationStatusOrAbsent,
  JournalState,
  WarningCode,
  WriteStep,
} from '../../../shared/write'
import { STATUS_LABELS } from './skills'

/**
 * The preview sheet's copy, as exhaustive maps over the closed unions in
 * `shared/write.ts` and `shared/ipc/envelope.ts`. The plan's own `message` is a
 * log detail; the sheet renders the code's sentence, so a new conflict or a new
 * call error cannot ship unlabelled.
 */

export const targetStatusLabel = (status: InstallationStatusOrAbsent): string =>
  status === 'absent' ? 'Not installed' : STATUS_LABELS[status]

export const CONFLICT_COPY: Readonly<Record<ConflictCode, string>> = {
  'target-exists': 'A skill with this name already exists in that folder. Agent Hub never overwrites a skill.',
  'target-absent': 'The target folder is gone. Preview again to see what is there now.',
  'target-outside-home': 'The target is outside this Mac’s home folder, which Agent Hub never writes to.',
  'target-not-directory': 'The target is not a folder, so there is nothing a skill could replace.',
  'target-unreadable': 'The target cannot be read. Check its permissions and preview again.',
  'agent-unavailable': 'That agent’s own folder does not exist on this Mac, so there is nowhere to install.',
  'source-absent': 'The chosen folder is gone. Preview again and choose it once more.',
  'source-not-directory': 'The chosen item is not a folder. A skill is installed from a folder.',
  'source-unreadable': 'The chosen folder cannot be read. Check its permissions and preview again.',
  'escaping-symlink': 'A link inside the chosen folder points outside it, so Agent Hub will not copy it.',
  'backup-absent': 'The backup is gone.',
  'backup-corrupt': 'The backup does not match its manifest, so it is not safe to restore.',
  'backup-unknown-format': 'This backup was written by a newer version of Agent Hub.',
}

export const WARNING_COPY: Readonly<Record<WarningCode, string>> = {
  'source-parent-absent': 'That agent’s skills folder does not exist yet, so it will be created.',
  'restore-recreates-path': 'The restore recreates a path that no longer exists.',
  'restore-file-drifted': 'The restore replaces files that changed since the backup.',
  'near-cap': 'This folder is larger than Agent Hub’s write cap, so the install may take a while.',
}

export const WRITE_STEP_LABELS: Readonly<Record<WriteStep, string>> = {
  plan: 'Preparing',
  backup: 'Backing up',
  stage: 'Writing files',
  swap: 'Moving into place',
  verify: 'Verifying',
  commit: 'Finishing',
  rollback: 'Rolling back',
}

/**
 * A refused preview or execute, as the sheet explains it. `plan-stale` has its
 * own expired state; it is mapped here anyway so the union stays closed.
 */
export const REFUSED_COPY: Readonly<Record<IpcErrorCode, string>> = {
  conflict: 'A scan is running, so a write cannot start. Wait for it to finish and preview again.',
  'not-permitted': 'That agent cannot be written to.',
  'not-found': 'The Installation to copy from is gone from the last scan. Rescan, or cancel and choose another row.',
  'plan-stale': 'The plan was replaced before it could run. Preview again to rebuild it.',
  'invalid-request': 'Agent Hub could not prepare this preview. Preview again, and check the log if it keeps failing.',
  'untrusted-sender': 'Agent Hub refused the request. Preview again from this window.',
  'contract-violation': 'Agent Hub received an answer it did not understand. Preview again.',
  internal: 'Agent Hub could not prepare this preview. Preview again, and check the log if it keeps failing.',
}

/**
 * The five steps a running install shows, in the journal's own order. Their
 * labels are the write path's step names, not a friendlier sequence: a second
 * sequence would be a second truth about the same moment (`skills-ux.md`).
 */
export const INSTALL_STEPS: readonly { readonly state: JournalState; readonly label: string }[] = [
  { state: 'planned', label: WRITE_STEP_LABELS.plan },
  { state: 'backed-up', label: WRITE_STEP_LABELS.backup },
  { state: 'staged', label: WRITE_STEP_LABELS.stage },
  { state: 'swapped', label: WRITE_STEP_LABELS.swap },
  { state: 'verified', label: WRITE_STEP_LABELS.verify },
]

/** 0-based index of the current step; committed means every step is done. */
export const stepIndex = (state: JournalState): number => {
  if (state === 'committed') return INSTALL_STEPS.length
  const index = INSTALL_STEPS.findIndex((step) => step.state === state)
  return index === -1 ? 0 : index
}

/** One labelled fact in a sheet's plan block. */
export interface PlanRow {
  readonly label: string
  readonly value: string
  readonly isMono?: boolean
  /** A stable hook for the tests that assert one fact, never a style hook. */
  readonly testId?: string
}
