import type { RequestOf, SuccessOf } from './channels'
import type { Result } from './envelope'
import type { InvokeChannel } from './names'

/**
 * The vocabulary the bridge type is computed with. Types only: the preload
 * imports the bridge, so nothing here may reach the bundle as a value.
 */

/** `'app:state'` splits into its group and its method, in that order. */
export type SplitChannel<C extends InvokeChannel> = C extends `${infer Group}:${infer Method}`
  ? readonly [group: Group, method: Method]
  : never

/** The prefix of a channel name, which is the preload group and the registry's key. */
export type GroupOf<C extends InvokeChannel> = SplitChannel<C>[0]

/** The verb after the prefix, which is the method on the group. */
export type MethodOf<C extends InvokeChannel> = SplitChannel<C>[1]

/**
 * The argument tuple a channel's method takes: one request where the schema
 * infers a value, none at all where it infers `undefined`. The rule is the
 * schema's, so a no-argument channel is not a special case to remember.
 */
export type ArgsOf<C extends InvokeChannel> = [RequestOf<C>] extends [undefined] ? [] : [input: RequestOf<C>]

/** Every call resolves the envelope; nothing rejects (`docs/architecture/ipc.md`). */
export type ReplyOf<C extends InvokeChannel> = Promise<Result<SuccessOf<C>>>

export type ChannelMethod<C extends InvokeChannel> = (...args: ArgsOf<C>) => ReplyOf<C>

export type ChannelsInGroup<Group extends string> = Extract<InvokeChannel, `${Group}:${string}`>

/**
 * One frozen group per prefix, one method per channel. A channel added to
 * `invokeChannels` appears here without a second edit; a group left without a
 * method fails the object that implements it.
 */
export type DerivedGroups = {
  readonly [Group in GroupOf<InvokeChannel>]: Readonly<{
    [Channel in ChannelsInGroup<Group> as MethodOf<Channel>]: ChannelMethod<Channel>
  }>
}
