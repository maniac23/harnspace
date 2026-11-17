import { statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'

/** The only host the scheme answers on. */
export const RENDERER_HOST = 'agent-hub'

/** The document every route is served from. */
export const DOCUMENT_FILE = 'index.html'

const NOT_FOUND = { kind: 'not-found' } as const

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain',
}

/** What the request says about itself, pulled off a `Request` before any decision. */
export interface RequestFacts {
  method: string
  host: string
  accept: string
  /** `request.initiatorOrigin`: absent when the browser itself is loading the document. */
  initiatorOrigin: string | null
  pathname: string
  /** The origin this app's renderer is served from, e.g. `app://agent-hub`. */
  rendererOrigin: string
}

export type Resolution =
  | { kind: 'file'; path: string; mime: string }
  | { kind: 'index'; path: string; mime: string }
  | { kind: 'not-found' }

/**
 * Rules 1–7 of the renderer host: whether a request is served a file, the
 * document, or nothing. The handler attaches headers and reads bytes; every
 * decision that can leak the filesystem is made here, where it is testable.
 */
export function resolveRequest(facts: RequestFacts, outputRoot: string): Resolution {
  if (facts.method !== 'GET' && facts.method !== 'HEAD') return NOT_FOUND
  if (facts.host !== RENDERER_HOST) return NOT_FOUND
  if (facts.initiatorOrigin !== null && facts.initiatorOrigin !== facts.rendererOrigin) return NOT_FOUND

  const decoded = decodePathname(facts.pathname)
  if (decoded === null) return NOT_FOUND

  // Anchoring on '.' makes a leading slash relative, so `resolve` cannot treat
  // the request as an absolute path on disk.
  const target = resolve(outputRoot, `.${decoded}`)
  const escaped = relative(outputRoot, target)
  if (escaped.startsWith('..') || isAbsolute(escaped)) return NOT_FOUND

  if (isFile(target)) return { kind: 'file', path: target, mime: mimeFor(target) }

  // The SPA fallback: only a document load gets `index.html`, so a missing
  // asset stays a missing asset. HEAD is answered by the GET path, per rule 1.
  const isDocumentLoad = facts.method === 'GET' || facts.method === 'HEAD'
  if (isDocumentLoad && facts.accept.includes('text/html')) {
    const document = join(outputRoot, DOCUMENT_FILE)
    if (isFile(document)) return { kind: 'index', path: document, mime: 'text/html' }
  }

  return NOT_FOUND
}

/**
 * Rule 8 and the `Cache-Control` half of rule 9. HTML is never cached so a
 * relaunch after an update cannot pair an old shell with new chunks; hashed
 * assets under `/assets/` never change under the same name.
 */
export function responseHeaders(options: {
  mime: string
  pathname: string
  contentSecurityPolicy: string
}): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': options.mime,
    'X-Content-Type-Options': 'nosniff',
  }

  if (options.mime === 'text/html') {
    headers['Content-Security-Policy'] = options.contentSecurityPolicy
    headers['Cache-Control'] = 'no-store'
    return headers
  }

  headers['Cache-Control'] = options.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store'
  return headers
}

function mimeFor(path: string): string {
  const dot = path.lastIndexOf('.')
  const extension = dot === -1 ? '' : path.slice(dot).toLowerCase()
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream'
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false
}

function decodePathname(pathname: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  return decoded
}
