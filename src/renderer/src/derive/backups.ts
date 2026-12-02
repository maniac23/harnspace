import type { AdapterDescriptor } from '../../../shared/adapters/types'
import type { BackupSummary } from '../../../shared/backups'
import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type { WriteOperation } from '../../../shared/write'
import { agentDisplayName } from './agents'
import { formatBytes } from './format'

/**
 * The Backups screen's derivation: one row per backup, newest first, from the
 * pushed `AppState.backups` (`docs/architecture/ipc.md`). A backup whose
 * manifest does not parse still gets a row — `usable: false` — because hiding
 * it would leave a directory the user can neither see nor delete
 * (`docs/architecture/backup-format.md`).
 *
 * Formatting lives here rather than in the view so a row's facts can be
 * asserted without a DOM.
 */

export const OPERATION_LABELS: Readonly<Record<WriteOperation, string>> = {
  install: 'Install',
  remove: 'Remove',
  restore: 'Restore',
}

export interface BackupRow {
  readonly id: string
  readonly isUsable: boolean
  /** The manifest's identity, absent only when it could not be read. */
  readonly operationLabel?: string
  readonly resourceName?: string
  readonly agentName?: string
  /** e.g. `23 Nov 2026, 09:41`, UTC so a fixture reads the same everywhere. */
  readonly createdAtLabel?: string
  readonly sizeLabel?: string
  readonly fileCount?: number
  readonly targetPath?: string
  readonly statusLabel?: string
}

export type BackupsSurface = { readonly kind: 'rows'; readonly rows: readonly BackupRow[] } | { readonly kind: 'empty' }

const formatCreatedAt = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })
}

const STATUS_LABELS: Readonly<Record<'absent' | 'detected' | 'managed' | 'drifted' | 'broken', string>> = {
  absent: 'Not installed',
  detected: 'Detected',
  managed: 'Managed',
  drifted: 'Drifted',
  broken: 'Broken',
}

const rowOf = (backup: BackupSummary, adapters: readonly AdapterDescriptor[]): BackupRow => {
  if (!backup.usable) return { id: backup.id, isUsable: false }

  return {
    id: backup.id,
    isUsable: true,
    operationLabel: OPERATION_LABELS[backup.operation],
    resourceName: backup.resourceName,
    agentName: agentDisplayName(adapters, backup.agentId),
    createdAtLabel: formatCreatedAt(backup.createdAt),
    sizeLabel: formatBytes(backup.totalBytes),
    fileCount: backup.fileCount,
    targetPath: backup.targetPath,
    statusLabel: STATUS_LABELS[backup.status],
  }
}

export const deriveBackupsSurface = (
  backups: readonly BackupSummary[],
  adapters: readonly AdapterDescriptor[],
): BackupsSurface => {
  if (backups.length === 0) return { kind: 'empty' }
  return { kind: 'rows', rows: backups.map((backup) => rowOf(backup, adapters)) }
}

/**
 * A failed delete, as the row explains it. `message` is a log detail
 * (`ipc.md`), so the copy is a closed map over the call's codes.
 */
export const DELETE_BACKUP_ERROR_COPY: Readonly<Record<IpcErrorCode, string>> = {
  'not-found': 'That backup is already gone. The list updates on the next state push.',
  conflict: 'A scan or a write is running. Wait for it to finish and delete again.',
  'not-permitted': 'This backup cannot be deleted.',
  'invalid-request': 'Harnspace could not delete this backup. Try again, and check the log if it keeps failing.',
  'plan-stale': 'Harnspace could not delete this backup. Try again.',
  'untrusted-sender': 'Harnspace refused the request. Try again from this window.',
  'contract-violation': 'Harnspace received an answer it did not understand. Try again.',
  internal: 'The backup could not be deleted. It is still listed; check its permissions and try again.',
}
