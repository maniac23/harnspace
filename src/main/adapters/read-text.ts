import { readFileSync, statSync } from 'node:fs'

import type { ProblemCode } from '../../shared/scan'
import { errorCode, messageOf } from '../fs/errors'

/**
 * One file read shared by every codec: the byte cap, UTF-8 strictness and the
 * read error are the same fact whoever is reading. The caller owns the path,
 * the severity and what a failure means for its kind.
 */

export interface TextFailure {
  readonly code: ProblemCode
  readonly message: string
}

export type TextRead =
  { readonly isOk: true; readonly text: string } | { readonly isOk: false; readonly failure: TextFailure }

export const readTextFile = (absolute: string, maxBytes: number): TextRead => {
  let stat
  try {
    stat = statSync(absolute)
  } catch (error) {
    return {
      isOk: false,
      failure: {
        code: errorCode(error) === 'ENOENT' ? 'missing-manifest' : 'unclassified',
        message: messageOf(error),
      },
    }
  }

  if (!stat.isFile()) {
    return { isOk: false, failure: { code: 'missing-manifest', message: 'not a file' } }
  }
  if (stat.size > maxBytes) {
    return {
      isOk: false,
      failure: { code: 'too-large', message: `larger than ${maxBytes} bytes` },
    }
  }

  try {
    return { isOk: true, text: new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(absolute)) }
  } catch (error) {
    if (error instanceof TypeError) {
      return { isOk: false, failure: { code: 'encoding-invalid', message: messageOf(error) } }
    }
    return { isOk: false, failure: { code: 'unclassified', message: messageOf(error) } }
  }
}
