import { statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'

/** The only host the scheme answers on. */
export const RENDERER_HOST = 'agent-hub'

/** The document every route is served from. */
export const DOCUMENT_FILE = 'index.html'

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

const NOT_FOUND = { kind: 'not-found' } as const

export interface RendererHost {
  /** The directory the scheme serves: the renderer build's output. */
  readonly outputRoot: string
  /** The origin the renderer runs under, e.g. `app://agent-hub`. */
  readonly origin: string
}

/** What the request says about itself, pulled off it before any decision. */
export interface RequestFacts {
  readonly method: string
  readonly host: string
  readonly accept: string
  /** `request.initiatorOrigin`: absent when the browser itself is loading the document. */
  readonly initiatorOrigin: string | null
  readonly pathname: string
}

export type Resolution =
  | { readonly kind: 'file'; readonly path: string; readonly mime: string }
  | { readonly kind: 'index'; readonly path: string; readonly mime: string }
  | { readonly kind: 'not-found' }

/**
 * Rules 1–7 of the renderer host: whether a request is served a file, the
 * document, or nothing. The handler attaches headers and reads bytes; every
 * decision that can leak the filesystem is made here, where it is testable.
 */
export const resolveRequest = (facts: RequestFacts, host: RendererHost): Resolution => {
  if (facts.method !== 'GET' && facts.method !== 'HEAD') return NOT_FOUND
  if (facts.host !== RENDERER_HOST) return NOT_FOUND
  if (facts.initiatorOrigin !== null && facts.initiatorOrigin !== host.origin) return NOT_FOUND

  const decoded = decodePathname(facts.pathname)
  if (decoded === null) return NOT_FOUND

  // Anchoring on '.' makes a leading slash relative, so `resolve` cannot treat
  // the request as an absolute path on disk.
  const target = resolve(host.outputRoot, `.${decoded}`)
  const pathWithinRoot = relative(host.outputRoot, target)
  if (pathWithinRoot.startsWith('..') || isAbsolute(pathWithinRoot)) return NOT_FOUND

  if (isFile(target)) return { kind: 'file', path: target, mime: mimeFor(target) }

  // The SPA fallback: only a document load gets `index.html`, so a missing
  // asset stays a missing asset. HEAD is answered by the GET path, per rule 1.
  if (facts.accept.includes('text/html')) {
    const document = join(host.outputRoot, DOCUMENT_FILE)
    if (isFile(document)) return { kind: 'index', path: document, mime: 'text/html' }
  }

  return NOT_FOUND
}

const mimeFor = (path: string): string => {
  const dot = path.lastIndexOf('.')
  const extension = dot === -1 ? '' : path.slice(dot).toLowerCase()
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream'
}

const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false

const decodePathname = (pathname: string): string | null => {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  return decoded.includes('\0') ? null : decoded
}
