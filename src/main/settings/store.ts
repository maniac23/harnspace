import type { Database } from 'better-sqlite3'
import { z } from 'zod'

import { AGENT_IDS, type AgentId } from '../../shared/agents'
import type { Settings, SettingsPatch, Theme } from '../../shared/ipc/state'
import { SettingsSchema } from '../../shared/ipc/state'
import type { LogSink } from '../diagnostics/log'

const KEYS = {
  theme: 'theme',
  agentSelection: 'agent_selection',
  setupCompleted: 'setup_completed',
} as const

const META_ERROR = {
  invalidValue: 'invalid-value',
  invalidJson: 'invalid-json',
} as const

/** The durable half of `AppState`; `revision` and the rest belong to its composer. */
export interface StoredSettings {
  readonly setupCompleted: boolean
  readonly settings: Settings
}

export interface SettingsStore {
  read(): StoredSettings
  patch(patch: SettingsPatch): StoredSettings
  /** Setup's completion is a stored fact, never optimistically applied. */
  completeSetup(): StoredSettings
}

export interface SettingsStoreOptions {
  readonly db: Database
  readonly log: LogSink
  /** Selection default is every agent, resolved by the registry later. */
  readonly agentIds?: readonly AgentId[]
}

/**
 * `app_meta` is a key/value table with JSON values; a missing key is its
 * default and an unparseable value degrades to it, unlike a corrupt index which
 * cannot degrade. Nothing here applies optimistically: the pushed state is what
 * turns the lights down.
 */
export const createSettingsStore = (options: SettingsStoreOptions): SettingsStore => {
  const agentIds = options.agentIds ?? AGENT_IDS
  let stored: StoredSettings = {
    setupCompleted: readSetupCompleted(options),
    settings: {
      theme: readTheme(options),
      agentSelection: readSelection(options, agentIds),
    },
  }

  return {
    read: () => stored,
    patch: (patch) => {
      const settings = { ...stored.settings }

      if (patch.theme !== undefined) {
        writeValue(options.db, KEYS.theme, patch.theme)
        settings.theme = patch.theme
      }
      if (patch.agentSelection !== undefined) {
        writeValue(options.db, KEYS.agentSelection, patch.agentSelection)
        settings.agentSelection = [...patch.agentSelection]
      }

      stored = { ...stored, settings }
      return stored
    },
    completeSetup: () => {
      writeValue(options.db, KEYS.setupCompleted, true)
      stored = { ...stored, setupCompleted: true }
      return stored
    },
  }
}

const readTheme = (options: SettingsStoreOptions): Theme =>
  readMeta(options, KEYS.theme, SettingsSchema.shape.theme, 'system')

const readSelection = (options: SettingsStoreOptions, agentIds: readonly AgentId[]): AgentId[] =>
  readMeta(options, KEYS.agentSelection, SettingsSchema.shape.agentSelection, [...agentIds])

const readSetupCompleted = (options: SettingsStoreOptions): boolean =>
  readMeta(options, KEYS.setupCompleted, z.boolean(), false)

const readMeta = <T>(options: SettingsStoreOptions, key: string, schema: z.ZodType<T>, fallback: T): T => {
  const value = readValue(options, key)
  if (value === null) return fallback

  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data

  options.log.emit('app-meta-unreadable', { key, code: META_ERROR.invalidValue })
  return fallback
}

/** Absent or unparseable both read as null; only a stored row can be a value. */
const readValue = (options: SettingsStoreOptions, key: string): unknown => {
  const row = options.db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key) as { value: string } | undefined
  if (row === undefined) return null

  try {
    return JSON.parse(row.value) as unknown
  } catch {
    options.log.emit('app-meta-unreadable', { key, code: META_ERROR.invalidJson })
    return null
  }
}

const writeValue = (db: Database, key: string, value: unknown): void => {
  db.prepare(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, JSON.stringify(value))
}
