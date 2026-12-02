import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type {
  ConflictCode,
  InstallationStatusOrAbsent,
  JournalState,
  RestoreOutcome,
  WarningCode,
  WriteOperation,
  WritePlan,
  WriteStep,
} from '../../../shared/write'
import type { CommittedScanState } from './committed-scan'
import { STATUS_LABELS } from './skills'

/**
 * The preview sheet's copy, as exhaustive maps over the closed unions in
 * `shared/write.ts` and `shared/ipc/envelope.ts`. The plan's own `message` is a
 * log detail; the sheet renders the code's sentence, so a new conflict or a new
 * call error cannot ship unlabelled.
 */

export const targetStatusLabel = (status: InstallationStatusOrAbsent): string =>
  status === 'absent' ? 'Not installed' : STATUS_LABELS[status]

/**
 * The result the executor's `verified` journal state accepted. Install and a
 * writing restore carry the tree hash the plan expected and execution matched;
 * a remove or the undo of a create carries absence, which is a result too and
 * never a tree hash to show.
 */
export type VerifiedResult = { readonly kind: 'tree'; readonly hash: string } | { readonly kind: 'absent' }

export const VERIFIED_LABEL = 'Verified'

export const verifiedResult = (plan: WritePlan): VerifiedResult | undefined => {
  if (plan.kind === 'remove' || (plan.kind === 'restore' && plan.restore?.writesTarget === false)) {
    return { kind: 'absent' }
  }
  if (plan.expectedSourceHash === undefined) return undefined
  return { kind: 'tree', hash: plan.expectedSourceHash }
}

/** A tree hash shown inline; the full digest stays one reveal away. */
export const shortTreeHash = (hash: string): string => {
  const prefix = 'sha256:'
  if (!hash.startsWith(prefix)) return hash.length <= 12 ? hash : `${hash.slice(0, 12)}…`
  const digest = hash.slice(prefix.length)
  return digest.length <= 12 ? hash : `${prefix}${digest.slice(0, 12)}…`
}

/** The committed sheet's one persistent line when the follow-up scan did not agree. */
export const committedScanNotice = (state: CommittedScanState): string => {
  if (state.kind === 'failed') return 'Write committed; the inventory refresh failed.'
  if (state.kind === 'disagrees') {
    return state.observed === 'absent'
      ? 'Write committed, but the scan that followed did not find this Installation.'
      : `Write committed, but the scan that followed found this Installation ${targetStatusLabel(state.observed)}.`
  }
  return ''
}

export const CONFLICT_COPY: Readonly<Record<ConflictCode, string>> = {
  'target-exists': 'A skill with this name already exists in that folder. Harnspace never overwrites a skill.',
  'target-absent': 'The target folder is gone. Preview again to see what is there now.',
  'target-outside-home': 'The target is outside this Mac’s home folder, which Harnspace never writes to.',
  'target-unreadable': 'The target cannot be read. Check its permissions and preview again.',
  'agent-unavailable': 'That agent’s own folder does not exist on this Mac, so there is nowhere to install.',
  'source-absent': 'The chosen folder is gone. Preview again and choose it once more.',
  'source-not-directory': 'The chosen item is not a folder. A skill is installed from a folder.',
  'source-invalid':
    'That folder is not a skill the target agent accepts. Check its SKILL.md and frontmatter, then preview again.',
  'source-unreadable': 'The chosen folder cannot be read. Check its permissions and preview again.',
  'escaping-symlink': 'A link inside the chosen folder points outside it, so Harnspace will not copy it.',
  'backup-absent': 'The backup is gone.',
  'backup-corrupt': 'The backup does not match its manifest, so it is not safe to restore.',
  'backup-unknown-format': 'This backup was written by a newer version of Harnspace.',
}

/** The committed restore's heading: the outcome the plan's facts imply. */
export const RESTORE_OUTCOME_TITLES: Readonly<Record<RestoreOutcome, string>> = {
  managed: 'Restored as Managed',
  detected: 'Restored as Detected',
  removed: 'Restored the previous absent state',
}

/**
 * The committed restore's sentence. A Detected restore says why it is not
 * Managed; a removed restore names the Installation it deleted. Only a backup
 * that carries a managed record may claim Managed.
 */
export const restoreOutcomeSentence = (outcome: RestoreOutcome, resourceName: string, agentName: string): string => {
  if (outcome === 'managed') return `${resourceName} is Managed for ${agentName} again.`
  if (outcome === 'detected') {
    return `${resourceName} is Detected for ${agentName}: its files are back, but the backup held no managed record.`
  }
  return `The ${resourceName} Installation was removed for ${agentName}.`
}

export const WARNING_COPY: Readonly<Record<WarningCode, string>> = {
  'source-parent-absent': 'That agent’s skills folder does not exist yet, so it will be created.',
  'restore-recreates-path': 'The restore recreates a path that no longer exists.',
  'restore-file-drifted': 'The restore replaces files that changed since the backup.',
  'restore-deletes-path': 'The restore deletes paths that are not in the backup.',
  'near-cap': 'This folder is larger than Harnspace’s write cap, so the install may take a while.',
}

export type RestoreCategoryKey = 'create' | 'replace' | 'delete' | 'unchanged'

export const RESTORE_CATEGORY_LABELS: Readonly<Record<RestoreCategoryKey, (count: number) => string>> = {
  create: (count) => (count === 1 ? 'is missing and will be created:' : 'are missing and will be created:'),
  replace: () => 'changed since the backup and will be replaced:',
  delete: (count) =>
    count === 1 ? 'is not in the backup and will be deleted:' : 'are not in the backup and will be deleted:',
  unchanged: (count) => (count === 1 ? 'is unchanged but will be rewritten:' : 'are unchanged but will be rewritten:'),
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
  'invalid-request': 'Harnspace could not prepare this preview. Preview again, and check the log if it keeps failing.',
  'untrusted-sender': 'Harnspace refused the request. Preview again from this window.',
  'contract-violation': 'Harnspace received an answer it did not understand. Preview again.',
  internal: 'Harnspace could not prepare this preview. Preview again, and check the log if it keeps failing.',
}

export interface WriteStepLabel {
  readonly state: JournalState
  readonly label: string
}

/**
 * The steps a running write shows, in the journal's own order. Their labels are
 * the write path's step names, not a friendlier sequence: a second sequence
 * would be a second truth about the same moment (`skills-ux.md`).
 */
export const INSTALL_STEPS: readonly WriteStepLabel[] = [
  { state: 'planned', label: WRITE_STEP_LABELS.plan },
  { state: 'backed-up', label: WRITE_STEP_LABELS.backup },
  { state: 'staged', label: WRITE_STEP_LABELS.stage },
  { state: 'swapped', label: WRITE_STEP_LABELS.swap },
  { state: 'verified', label: WRITE_STEP_LABELS.verify },
]

/** The remove's rename is the install's "moving into place" in reverse. */
const REMOVE_SWAP_LABEL = 'Moving aside'

/**
 * A remove is three steps instead of five (`skills-ux.md`): the plan is already
 * on screen, and the target is renamed aside rather than staged and swapped.
 */
export const REMOVE_STEPS: readonly WriteStepLabel[] = [
  { state: 'backed-up', label: WRITE_STEP_LABELS.backup },
  { state: 'swapped', label: REMOVE_SWAP_LABEL },
  { state: 'verified', label: WRITE_STEP_LABELS.verify },
]

export const stepsFor = (operation: WriteOperation): readonly WriteStepLabel[] =>
  operation === 'remove' ? REMOVE_STEPS : INSTALL_STEPS

/** A failed remove names the same step its running sheet was showing. */
export const stepLabel = (operation: WriteOperation, step: WriteStep): string =>
  operation === 'remove' && step === 'swap' ? REMOVE_SWAP_LABEL : WRITE_STEP_LABELS[step]

/** 0-based index of the current step; committed means every step is done. */
export const stepIndex = (steps: readonly WriteStepLabel[], state: JournalState): number => {
  if (state === 'committed') return steps.length
  const index = steps.findIndex((step) => step.state === state)
  return index === -1 ? 0 : index
}

/**
 * A refusal that reads differently for a remove: the Installation was named by
 * the row, so "rescan and open its row again" is the recovery, not a picker.
 */
const REMOVE_REFUSED_COPY: Readonly<Record<IpcErrorCode, string>> = {
  ...REFUSED_COPY,
  'not-found': 'That Installation is gone from the last scan. Rescan, then open its row again.',
}

/** A restore whose backup cannot be read or whose files no longer verify. */
const RESTORE_REFUSED_COPY: Readonly<Record<IpcErrorCode, string>> = {
  ...REFUSED_COPY,
  'not-permitted': 'This backup cannot be read or does not match its manifest, so it cannot be restored.',
  'not-found': 'That backup is gone from this Mac. Reveal opens nothing; the list is as of the last state push.',
}

const REFUSED_COPY_BY_OPERATION: Readonly<Record<WriteOperation, Readonly<Record<IpcErrorCode, string>>>> = {
  install: REFUSED_COPY,
  remove: REMOVE_REFUSED_COPY,
  restore: RESTORE_REFUSED_COPY,
}

export const refusalCopy = (operation: WriteOperation, code: IpcErrorCode): string =>
  REFUSED_COPY_BY_OPERATION[operation][code]

/** The remove and restore sheets draw this many paths; the count is the true one. */
export const PATH_LIST_CAP = 200

/** One labelled fact in a sheet's plan block. */
export interface PlanRow {
  readonly label: string
  readonly value: string
  readonly isMono?: boolean
  /** A stable hook for the tests that assert one fact, never a style hook. */
  readonly testId?: string
}
