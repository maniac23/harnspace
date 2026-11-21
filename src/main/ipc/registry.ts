import { channelContracts, type RequestOf, type SuccessOf } from '../../shared/ipc/channels'
import type { InvokeChannel } from '../../shared/ipc/names'
import type { Result } from '../../shared/ipc/envelope'
import type { LogSink } from '../diagnostics/log'
import { issuePaths } from '../issue-paths'
import { StateCompositionError } from '../state/app-state'
import type { SenderFacts } from './guard'
import { IpcRefusal } from './refusal'

export type ChannelHandlers = {
  readonly [C in InvokeChannel]: (request: RequestOf<C>) => SuccessOf<C> | Promise<SuccessOf<C>>
}

export interface Invoker {
  invoke<C extends InvokeChannel>(channel: C, raw: unknown, sender: SenderFacts): Promise<Result<SuccessOf<C>>>
}

export interface InvokerOptions {
  readonly handlers: ChannelHandlers
  readonly log: LogSink
}

/**
 * Guard, parse, run, wrap. One path for every channel, and a handler never
 * throws out: Electron would drop the code and the renderer would have to
 * narrow a rejected promise.
 */
export const createInvoker = (options: InvokerOptions): Invoker => ({
  invoke: async <C extends InvokeChannel>(
    channel: C,
    raw: unknown,
    sender: SenderFacts,
  ): Promise<Result<SuccessOf<C>>> => {
    if (!sender.isTrusted) {
      options.log.emit('untrusted-sender', {
        channel,
        origin: sender.origin,
        senderId: sender.senderId,
      })
      return { ok: false, error: { code: 'untrusted-sender' } }
    }

    const parsed = channelContracts[channel].request.safeParse(raw)
    if (!parsed.success) {
      options.log.emit('invalid-request', {
        channel,
        issues: issuePaths(parsed.error),
      })
      return { ok: false, error: { code: 'invalid-request' } }
    }

    try {
      const handler = options.handlers[channel] as (request: RequestOf<C>) => SuccessOf<C> | Promise<SuccessOf<C>>
      const data = await handler(parsed.data as RequestOf<C>)
      return { ok: true, data }
    } catch (error) {
      // A refusal is an answer, not a bug: its code crosses the wire and no
      // stack is logged. The composer's refusal is the opposite — a bug with a
      // name, its own event and its paths.
      if (error instanceof IpcRefusal) {
        return { ok: false, error: { code: error.code } }
      }

      if (error instanceof StateCompositionError) {
        options.log.emit('state-invalid', { issues: error.issues })
      } else {
        options.log.emit('handler-error', {
          channel,
          code: 'internal',
          message: error instanceof Error ? error.message : 'unknown',
          stack: error instanceof Error ? error.stack : undefined,
        })
      }
      return { ok: false, error: { code: 'internal' } }
    }
  },
})
