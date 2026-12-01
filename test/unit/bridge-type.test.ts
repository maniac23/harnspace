import { describe, expect, it } from 'vitest'

import type { Bridge } from '../../src/shared/ipc/bridge'
import type { DiagnosticRecord } from '../../src/shared/diagnostics'
import type { RequestOf, SuccessOf } from '../../src/shared/ipc/channels'
import type { GroupOf, MethodOf, SplitChannel } from '../../src/shared/ipc/derive'
import type { Result } from '../../src/shared/ipc/envelope'
import type { InvokeChannel } from '../../src/shared/ipc/names'

/**
 * The type half of the surface test. `tsc` checks every line here; the runtime
 * assertions only keep the constants alive, since a type that fails to hold
 * makes the file fail to compile rather than fail an `expect`.
 */
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T

/** The member the bridge exposes for one channel, found by splitting the name a second time. */
type MemberOf<C extends InvokeChannel> = C extends `${infer Group}:${infer Method}`
  ? Group extends keyof Bridge
    ? Method extends keyof Bridge[Group]
      ? Bridge[Group][Method]
      : never
    : never
  : never

/** The tuple the schema's request implies: one argument, or none when it infers `undefined`. */
type ExpectedArgs<C extends InvokeChannel> = [RequestOf<C>] extends [undefined] ? [] : [input: RequestOf<C>]

type ResultReply<C extends InvokeChannel> = Promise<Result<SuccessOf<C>>>

/**
 * Two rows per channel in the table: the bridge's member takes exactly the
 * derived arguments and returns exactly the envelope-bearing promise. A channel
 * added to `invokeChannels` adds two checked rows with no second edit.
 */
type EveryChannelTakesDerivedArgs = {
  [C in InvokeChannel]: Equal<Parameters<MemberOf<C>>, ExpectedArgs<C>>
}

type EveryChannelReturnsDerivedReply = {
  [C in InvokeChannel]: Equal<ReturnType<MemberOf<C>>, ResultReply<C>>
}

const isEveryChannelArgTupleDerived: Assert<
  Equal<EveryChannelTakesDerivedArgs[keyof EveryChannelTakesDerivedArgs], true>
> = true

const isEveryChannelReplyDerived: Assert<
  Equal<EveryChannelReturnsDerivedReply[keyof EveryChannelReturnsDerivedReply], true>
> = true

const isSplitGroupThenMethod: Assert<Equal<SplitChannel<'app:state'>, readonly [group: 'app', method: 'state']>> = true
const isGroupThePrefix: Assert<Equal<GroupOf<'app:state'>, 'app'>> = true
const isMethodTheVerb: Assert<Equal<MethodOf<'app:state'>, 'state'>> = true

/**
 * The group set, computed from the table here rather than through `GroupOf`, so
 * a derivation that collapsed cannot satisfy both sides at once. Subscriptions
 * are the `on*` members; every other key the bridge exposes must be a group.
 */
type PrefixOf<C extends string> = C extends `${infer Group}:${string}` ? Group : never
type TableGroupSet = PrefixOf<InvokeChannel>
type BridgeGroupKeys = Exclude<keyof Bridge, `on${string}`>

const isGroupSetDerived: Assert<Equal<BridgeGroupKeys, TableGroupSet>> = true

/** The fire-and-forget member is not derived: it takes a record and returns nothing. */
const isReportADiagnosticRecord: Assert<
  Equal<Parameters<Bridge['diagnostics']['report']>, [record: DiagnosticRecord]>
> = true

const isReportFireAndForget: Assert<Equal<ReturnType<Bridge['diagnostics']['report']>, void>> = true

describe('the bridge type', () => {
  it('derives every channel’s arguments and reply from its schema pair', () => {
    expect(isEveryChannelArgTupleDerived).toBe(true)
    expect(isEveryChannelReplyDerived).toBe(true)
  })

  it('splits a channel name into its group and its method', () => {
    expect(isSplitGroupThenMethod).toBe(true)
    expect(isGroupThePrefix).toBe(true)
    expect(isMethodTheVerb).toBe(true)
  })

  it('derives the bridge’s group set from the table', () => {
    expect(isGroupSetDerived).toBe(true)
  })

  it('types the report member as a fire-and-forget record', () => {
    expect(isReportADiagnosticRecord).toBe(true)
    expect(isReportFireAndForget).toBe(true)
  })
})
