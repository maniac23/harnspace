import { z, type ZodType } from 'zod'

import { BackupRefSchema } from '../backups'
import { McpCopyRequestSchema } from '../mcp'
import {
  ExecuteInputSchema,
  PreviewInstallInputSchema,
  PreviewOutcomeSchema,
  PreviewRemoveInputSchema,
  PreviewRestoreInputSchema,
  WriteOutcomeSchema,
} from '../write'
import type { InvokeChannel } from './names'
import { AppStateSchema, RevealTargetSchema, SettingsPatchSchema } from './state'

/** The pair `docs/architecture/ipc.md` describes: main parses the request strictly, the renderer the response. */
export interface ChannelContract<I = unknown, O = unknown> {
  readonly request: ZodType<I>
  readonly success: ZodType<O>
}

/**
 * One schema pair per channel, keyed by the wire string. `satisfies` checks the
 * pair against the invoke list in both directions: a listed channel with no pair
 * is a missing property, and a pair with no channel is an excess one.
 */
export const channelContracts = {
  'app:state': {
    request: z.undefined(),
    success: AppStateSchema,
  },
  'app:completeSetup': {
    request: z.undefined(),
    success: z.null(),
  },
  'app:resetIndex': {
    request: z.undefined(),
    success: z.null(),
  },
  'scan:start': {
    request: z.undefined(),
    success: z.null(),
  },
  'scan:cancel': {
    request: z.undefined(),
    success: z.null(),
  },
  'writes:previewInstall': {
    request: PreviewInstallInputSchema,
    success: PreviewOutcomeSchema,
  },
  'writes:previewRemove': {
    request: PreviewRemoveInputSchema,
    success: PreviewOutcomeSchema,
  },
  'writes:previewRestore': {
    request: PreviewRestoreInputSchema,
    success: PreviewOutcomeSchema,
  },
  'writes:execute': {
    request: ExecuteInputSchema,
    success: WriteOutcomeSchema,
  },
  'backups:delete': {
    request: BackupRefSchema,
    success: z.null(),
  },
  'settings:set': {
    request: SettingsPatchSchema,
    success: z.null(),
  },
  'system:reveal': {
    request: RevealTargetSchema,
    success: z.null(),
  },
  'mcp:copyJson': {
    request: McpCopyRequestSchema,
    success: z.null(),
  },
  'diagnostics:copySnapshot': {
    request: z.undefined(),
    success: z.null(),
  },
} satisfies Record<InvokeChannel, ChannelContract>

export type RequestOf<C extends InvokeChannel> = z.infer<(typeof channelContracts)[C]['request']>
export type SuccessOf<C extends InvokeChannel> = z.infer<(typeof channelContracts)[C]['success']>
