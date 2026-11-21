import { createHash } from 'node:crypto'

import type { AgentId } from '../../shared/agents'
import type { ExtraValue, McpEnablement, McpServerEntry, McpValue, Transport } from '../../shared/mcp'

/**
 * `mcp.md`'s per-agent normalisation in one function per shape. Field names and
 * transport rules are a profile, not a branch per agent: the code is shared and
 * the agent only supplies what its own file means.
 *
 * Masking happens here and only here. A literal `env` or `headers` value never
 * enters the scan result, the index, the bridge or the clipboard.
 */

export type NormaliseMcpEntry = (name: string, raw: unknown) => McpServerEntry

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

const maskedValue = (value: unknown): McpValue =>
  typeof value === 'string'
    ? referenceOr(value, () => ({ kind: 'masked', digest: digestOf(value) }))
    : shown(String(value))

const extraValue = (value: unknown, key: string): ExtraValue => {
  if (typeof value === 'string') {
    return referenceOr(value, () =>
      EXTRA_ALLOWLIST.has(key) ? shown(value) : { kind: 'masked', digest: digestOf(value) },
    )
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value
  if (Array.isArray(value)) return value.map((item) => extraValue(item, key))
  if (isPlainObject(value)) {
    const record: Record<string, ExtraValue> = {}
    for (const [childKey, child] of Object.entries(value)) record[childKey] = extraValue(child, childKey)
    return record
  }
  return null
}

const stringField = (raw: Record<string, unknown>, key: string): string | undefined =>
  typeof raw[key] === 'string' ? raw[key] : undefined

const stringArray = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined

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

const fieldMapping = (raw: Record<string, unknown>, profile: Profile): Fields => {
  const commandValue = raw.command
  const first = Array.isArray(commandValue) ? commandValue[0] : undefined
  const command = profile.isCommandArray
    ? typeof first === 'string'
      ? first
      : stringField(raw, 'command')
    : stringField(raw, 'command')
  const args = profile.isCommandArray
    ? Array.isArray(commandValue)
      ? stringArray(commandValue.slice(1))
      : undefined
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

const recognisedKeys = (profile: Profile): ReadonlySet<string> => {
  const keys = new Set(['type', 'command', 'url', profile.envField, profile.headersField])
  if (!profile.isCommandArray) keys.add('args')
  if (profile.isCwdRead) keys.add('cwd')
  if (profile.isEnvFileRead) keys.add('envFile')
  if (profile.enablement === 'enabled' || profile.enablement === 'either') keys.add('enabled')
  if (profile.enablement === 'disabled' || profile.enablement === 'either') keys.add('disabled')
  return keys
}

const profileFor = (agentId: AgentId): Profile => {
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
        transport: copilotTransport,
      }
  }
}

export const normaliserFor = (agentId: AgentId): NormaliseMcpEntry => {
  const profile = profileFor(agentId)
  const recognised = recognisedKeys(profile)

  return (name, raw) => {
    const entry = isPlainObject(raw) ? raw : { value: raw }
    const fields = fieldMapping(entry, profile)

    const extra: Record<string, ExtraValue> = {}
    for (const [key, value] of Object.entries(entry)) {
      if (!recognised.has(key)) extra[key] = extraValue(value, key)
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
