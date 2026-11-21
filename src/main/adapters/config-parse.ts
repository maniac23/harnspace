import { parse as parseJsonc, printParseErrorCode, type ParseError } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'

import type { SourceFormat } from '../../shared/adapters/types'

/**
 * The file formats a descriptor can name, parsed in one place: MCP configs and
 * OpenCode's plugin list read the same files through the same rules. The caller
 * owns what a failure means for its kind.
 */

export type ParseOutcome =
  { readonly isValid: true; readonly value: unknown } | { readonly isValid: false; readonly message: string }

export type KeyPathRead =
  | { readonly kind: 'absent' }
  | { readonly kind: 'invalid'; readonly message: string }
  | { readonly kind: 'value'; readonly value: unknown }

export const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const stripJsonComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')

/** ADR-0011: a JSONC file holding only comments declares nothing. */
export const isCommentsOnlyJsonc = (text: string): boolean => stripJsonComments(text).trim() === ''

export const parseConfig = (text: string, format: SourceFormat): ParseOutcome => {
  try {
    switch (format) {
      case 'json':
        return { isValid: true, value: JSON.parse(text) }
      case 'jsonc': {
        const errors: ParseError[] = []
        const value: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
        if (errors.length > 0) {
          const [first] = errors
          return {
            isValid: false,
            message: first === undefined ? 'invalid JSONC' : printParseErrorCode(first.error),
          }
        }
        return { isValid: true, value }
      }
      case 'toml':
        return { isValid: true, value: parseToml(text) }
      case 'skill-md':
        return { isValid: false, message: 'a skill format cannot hold configuration' }
    }
  } catch (error) {
    return { isValid: false, message: error instanceof Error ? error.message : String(error) }
  }
}

/** A dotted key path through parsed config. A missing key is empty, not a failure. */
export const readKeyPath = (value: unknown, keyPath: string): KeyPathRead => {
  let current = value
  for (const key of keyPath.split('.')) {
    if (!isPlainObject(current)) {
      return { kind: 'invalid', message: `"${keyPath}" is not a map` }
    }
    if (!(key in current)) return { kind: 'absent' }
    current = current[key]
  }
  return { kind: 'value', value: current }
}
