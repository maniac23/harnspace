import { createHash } from 'node:crypto'

import type { AgentId } from '../../shared/agents'
import type { SourceDescriptor } from '../../shared/adapters/types'
import {
  isVscodeMcpShape,
  type ExtraValue,
  type McpEnablement,
  type McpServerEntry,
  type McpValue,
  type Transport,
} from '../../shared/mcp'
import { registerMaskedLiteral } from '../diagnostics/scrub'

/**
 * `mcp.md`'s per-agent normalisation in one function per shape. Field names and
 * transport rules are a profile, not a branch per agent: the code is shared and
 * the agent only supplies what its own file means.
 *
 * Masking happens here and only here. A literal `env` or `headers` value never
 * enters the scan result, the index, the bridge or the clipboard.
 */

export type NormaliseMcpEntry = (name: string, raw: unknown, source: SourceDescriptor) => McpServerEntry

const DIGEST_LENGTH = 4

const INTERPOLATION = /^(?:\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|\{[a-z]+:[^}]+\})$/

/** The keys whose string values are structural, not secret (`mcp.md`). */
const EXTRA_ALLOWLIST: ReadonlySet<string> = new Set([
  'type',
  'command',
  'url',
  'cwd',
  'envFile',
  'args',
  'env_vars',
  'bearer_token_env_var',
  'env_http_headers',
  'scopes',
  'tools',
  'enabled_tools',
  'disabled_tools',
])

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isReference = (value: string): boolean => INTERPOLATION.test(value)

const digestOf = (value: string): string => createHash('sha256').update(value).digest('hex').slice(0, DIGEST_LENGTH)

const shown = (value: string): McpValue => ({ kind: 'shown', value })

const referenceOr = (value: string, otherwise: () => McpValue): McpValue =>
  isReference(value) ? { kind: 'reference', value } : otherwise()

/** The text a masked literal is compared by; a non-string env value is a literal too. */
const literalText = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return String(value)
  return JSON.stringify(value) ?? String(value)
}

const maskedValue = (value: unknown): McpValue => {
  const text = literalText(value)
  return referenceOr(text, () => {
    registerMaskedLiteral(text)
    return { kind: 'masked', digest: digestOf(text) }
  })
}

/**
 * Strings under an allowlisted key stay visible, because `env_http_headers`
 * names a variable per header rather than holding a value (`mcp.md`). The
 * allowance reaches the key's direct values only: a nested object starts a new
 * key context, so `tools: { oauth: { client_secret } }` masks the secret.
 * A malformed `env` or `headers` value that falls through to `extra` is still
 * registered for the log scrub set, because it is a literal from that field.
 */
const extraValue = (value: unknown, key: string, isParentAllowed = false, isSensitive = false): ExtraValue => {
  const isAllowed = isParentAllowed || EXTRA_ALLOWLIST.has(key)
  if (typeof value === 'string') {
    return referenceOr(value, () => {
      if (isSensitive) registerMaskedLiteral(value)
      return isAllowed ? shown(value) : { kind: 'masked', digest: digestOf(value) }
    })
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value
  if (Array.isArray(value)) return value.map((item) => extraValue(item, key, isAllowed, isSensitive))
  if (isPlainObject(value)) {
    const record: Record<string, ExtraValue> = {}
    for (const [childKey, child] of Object.entries(value)) {
      // An array is still the key's own collection of names; a plain object is a
      // new key context, so only it ends the allowance.
      record[childKey] = extraValue(child, childKey, isAllowed && !isPlainObject(child), isSensitive)
    }
    return record
  }
  return null
}

const stringField = (raw: Record<string, unknown>, key: string): string | undefined =>
  typeof raw[key] === 'string' ? raw[key] : undefined

const stringArray = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.every((item): item is string => typeof item === 'string') ? value : undefined

const envRecord = (value: unknown): Record<string, McpValue> | undefined => {
  if (!isPlainObject(value)) return undefined
  const record: Record<string, McpValue> = {}
  for (const [key, item] of Object.entries(value)) record[key] = maskedValue(item)
  return record
}

interface Fields {
  readonly command?: string
  readonly args?: string[]
  readonly env?: Readonly<Record<string, McpValue>>
  readonly envFile?: string
  readonly cwd?: string
  readonly url?: string
  readonly headers?: Readonly<Record<string, McpValue>>
}

interface Profile {
  readonly envField: string
  readonly headersField: string
  readonly isCwdRead: boolean
  readonly isEnvFileRead: boolean
  readonly isCommandArray: boolean
  readonly enablement: 'unknown' | 'enabled' | 'disabled' | 'either'
  readonly transport: (raw: Record<string, unknown>) => Transport
}

const claudeTransport = (raw: Record<string, unknown>): Transport => {
  const type = stringField(raw, 'type')?.toLowerCase()
  if (type === undefined) return stringField(raw, 'command') === undefined ? 'unknown' : 'stdio'
  switch (type) {
    case 'stdio':
      return 'stdio'
    case 'http':
    case 'streamable-http':
      return 'http'
    case 'sse':
      return 'sse'
    case 'ws':
      return 'ws'
    default:
      return 'unknown'
  }
}

const shapedTransport = (raw: Record<string, unknown>): Transport => {
  const hasCommand = stringField(raw, 'command') !== undefined
  const hasUrl = stringField(raw, 'url') !== undefined
  if (hasCommand && hasUrl) return 'unknown'
  if (hasCommand) return 'stdio'
  if (hasUrl) return 'http'
  return 'unknown'
}

const opencodeTransport = (raw: Record<string, unknown>): Transport => {
  const type = stringField(raw, 'type')?.toLowerCase()
  if (type === 'local') return 'stdio'
  if (type === 'remote') return 'http'
  return 'unknown'
}

const copilotTransport = (raw: Record<string, unknown>): Transport => {
  const type = stringField(raw, 'type')?.toLowerCase()
  if (type === undefined) return shapedTransport(raw)
  switch (type) {
    case 'local':
    case 'stdio':
      return 'stdio'
    case 'http':
    case 'streamable-http':
      return 'http'
    case 'sse':
      return 'sse'
    default:
      return 'unknown'
  }
}

/**
 * VS Code's `servers` shape requires a `type`, and its accepted vocabulary is
 * the transport names alone. A `local` here is not Copilot's portable default:
 * it is a value this parser cannot serve, so the entry is unknown (`mcp.md`).
 */
const copilotVscodeTransport = (raw: Record<string, unknown>): Transport => {
  switch (stringField(raw, 'type')?.toLowerCase()) {
    case 'stdio':
      return 'stdio'
    case 'http':
      return 'http'
    case 'sse':
      return 'sse'
    default:
      return 'unknown'
  }
}

const fieldMapping = (raw: Record<string, unknown>, profile: Profile): Fields => {
  const commandValue = raw.command
  const commandParts = profile.isCommandArray && Array.isArray(commandValue) ? stringArray(commandValue) : undefined
  const command = profile.isCommandArray
    ? (commandParts?.[0] ?? stringField(raw, 'command'))
    : stringField(raw, 'command')
  const args = profile.isCommandArray
    ? commandParts === undefined
      ? undefined
      : commandParts.slice(1)
    : stringArray(raw.args)

  const env = envRecord(raw[profile.envField])
  const headers = envRecord(raw[profile.headersField])
  const envFile = profile.isEnvFileRead ? stringField(raw, 'envFile') : undefined
  const cwd = profile.isCwdRead ? stringField(raw, 'cwd') : undefined
  const url = stringField(raw, 'url')

  return {
    ...(command === undefined ? {} : { command }),
    ...(args === undefined ? {} : { args }),
    ...(env === undefined ? {} : { env }),
    ...(envFile === undefined ? {} : { envFile }),
    ...(cwd === undefined ? {} : { cwd }),
    ...(url === undefined ? {} : { url }),
    ...(headers === undefined ? {} : { headers }),
  }
}

const enablementOf = (raw: Record<string, unknown>, profile: Profile): McpEnablement => {
  switch (profile.enablement) {
    case 'unknown':
      return 'unknown'
    case 'enabled':
      return raw.enabled === false ? 'off' : 'on'
    case 'disabled':
      return raw.disabled === true ? 'off' : 'on'
    case 'either':
      if (typeof raw.disabled === 'boolean') return raw.disabled ? 'off' : 'on'
      if (typeof raw.enabled === 'boolean') return raw.enabled ? 'on' : 'off'
      return 'on'
  }
}

/**
 * The keys this entry actually consumed into a field. A recognised key whose
 * value has the wrong shape is not consumed, so it falls through to `extra`
 * instead of disappearing — "nothing is dropped" (`mcp.md`).
 */
const consumedKeys = (raw: Record<string, unknown>, profile: Profile): ReadonlySet<string> => {
  const keys = new Set<string>()
  const commandValue = raw.command

  if (typeof raw.type === 'string') keys.add('type')
  if (profile.isCommandArray) {
    if (typeof commandValue === 'string' || stringArray(commandValue) !== undefined) keys.add('command')
  } else if (typeof commandValue === 'string') {
    keys.add('command')
  }
  if (!profile.isCommandArray && stringArray(raw.args) !== undefined) keys.add('args')
  if (isPlainObject(raw[profile.envField])) keys.add(profile.envField)
  if (isPlainObject(raw[profile.headersField])) keys.add(profile.headersField)
  if (profile.isCwdRead && typeof raw.cwd === 'string') keys.add('cwd')
  if (profile.isEnvFileRead && typeof raw.envFile === 'string') keys.add('envFile')
  if (typeof raw.url === 'string') keys.add('url')
  if ((profile.enablement === 'enabled' || profile.enablement === 'either') && typeof raw.enabled === 'boolean') {
    keys.add('enabled')
  }
  if ((profile.enablement === 'disabled' || profile.enablement === 'either') && typeof raw.disabled === 'boolean') {
    keys.add('disabled')
  }

  return keys
}

const profileFor = (agentId: AgentId, source: SourceDescriptor): Profile => {
  switch (agentId) {
    case 'claude-code':
      return {
        envField: 'env',
        headersField: 'headers',
        isCwdRead: false,
        isEnvFileRead: false,
        isCommandArray: false,
        enablement: 'unknown',
        transport: claudeTransport,
      }
    case 'codex':
      return {
        envField: 'env',
        headersField: 'http_headers',
        isCwdRead: true,
        isEnvFileRead: false,
        isCommandArray: false,
        enablement: 'enabled',
        transport: shapedTransport,
      }
    case 'opencode':
      return {
        envField: 'environment',
        headersField: 'headers',
        isCwdRead: true,
        isEnvFileRead: false,
        isCommandArray: true,
        enablement: 'either',
        transport: opencodeTransport,
      }
    case 'cursor':
      return {
        envField: 'env',
        headersField: 'headers',
        isCwdRead: false,
        isEnvFileRead: true,
        isCommandArray: false,
        enablement: 'unknown',
        transport: shapedTransport,
      }
    case 'copilot-vscode':
      return {
        envField: 'env',
        headersField: 'headers',
        isCwdRead: true,
        isEnvFileRead: true,
        isCommandArray: false,
        enablement: 'unknown',
        // One agent reads two formats; the source's container says which rule
        // applies (`mcp.md`).
        transport: isVscodeMcpShape(source) ? copilotVscodeTransport : copilotTransport,
      }
  }
}

export const normaliserFor = (agentId: AgentId): NormaliseMcpEntry => {
  return (name, raw, source) => {
    const profile = profileFor(agentId, source)
    const entry = isPlainObject(raw) ? raw : { value: raw }
    const fields = fieldMapping(entry, profile)
    const consumed = consumedKeys(entry, profile)

    const extra: Record<string, ExtraValue> = {}
    for (const [key, value] of Object.entries(entry)) {
      if (consumed.has(key)) continue
      const isSensitive = key === profile.envField || key === profile.headersField
      extra[key] = extraValue(value, key, false, isSensitive)
    }

    const rawType = stringField(entry, 'type')

    return {
      name: name.trim() !== '' ? name.trim() : name,
      transport: profile.transport(entry),
      ...(rawType === undefined ? {} : { rawType }),
      ...fields,
      enablement: enablementOf(entry, profile),
      extra,
    }
  }
}
