import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import { net, protocol } from 'electron'

import { productionContentSecurityPolicy } from '../csp'
import type { ThemeName } from '../design-tokens'
import { RENDERER_HOST, resolveRequest, type RequestFacts, type RendererHost } from './request'
import { responseHeaders } from './response-headers'

export const SCHEME = 'app'
export const RENDERER_ORIGIN = `app://${RENDERER_HOST}`
export const ERROR_PAGE_PATH = '/error.html'

/**
 * Electron sets `initiatorOrigin` on the request it hands the handler, but its
 * 45.x types still describe a plain `GlobalRequest` without it. The property is
 * named here once, so the gap is visible rather than worked around inline.
 */
type RequestWithInitiator = Request & { initiatorOrigin?: string }

export interface SchemeOptions extends RendererHost {
  /**
   * Read per document rather than captured at launch, so a reload after the
   * system appearance changed is themed correctly.
   */
  readonly theme: () => ThemeName
}

/**
 * Registered before `app` is ready, because privileges cannot be granted later.
 * `standard` gives the scheme a tuple origin, which is what makes history
 * routing, relative URLs and the origin guard real rather than decorative.
 */
export const registerAppSchemePrivileges = (): void => {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        codeCache: true,
        bypassCSP: false,
        allowServiceWorkers: false,
        corsEnabled: false,
        stream: false,
        allowExtensions: false,
      },
    },
  ])
}

/**
 * Serves the built renderer over `app://agent-hub`. Every decision that can
 * leak the output directory is made in `resolveRequest`; this function reads
 * bytes, fills the document's placeholders, attaches the policy, and drops the
 * body for a HEAD.
 */
export const handleAppScheme = (options: SchemeOptions): void => {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url)
    const facts: RequestFacts = {
      method: request.method,
      host: url.host,
      accept: request.headers.get('accept') ?? '',
      initiatorOrigin: (request as RequestWithInitiator).initiatorOrigin ?? null,
      pathname: url.pathname,
    }

    const resolution = resolveRequest(facts, options)
    if (resolution.kind === 'not-found') {
      return new Response(null, { status: 404, headers: { 'X-Content-Type-Options': 'nosniff' } })
    }

    const headers = responseHeaders({
      mime: resolution.mime,
      pathname: url.pathname,
      contentSecurityPolicy: productionContentSecurityPolicy,
    })

    if (request.method === 'HEAD') return new Response(null, { status: 200, headers })

    if (resolution.mime === 'text/html') {
      const document = await fillDocument(resolution.path, {
        theme: options.theme(),
        code: sanitiseCode(url.searchParams.get('code')),
      })
      return new Response(document, { status: 200, headers })
    }

    // `net.fetch` on a file URL resolves inside `app.asar`, which is the claim
    // the packaged end-to-end test exists to prove.
    const file = await net.fetch(pathToFileURL(resolution.path).toString())
    return new Response(file.body, { status: 200, headers })
  })
}

/**
 * The documents are served with `{{placeholder}}` slots rather than script: the
 * theme is resolved in main before the bytes exist, and the failure page cannot
 * depend on code that has just failed to report which failure it was.
 */
const fillDocument = async (path: string, values: Readonly<Record<string, string>>): Promise<string> => {
  const template = await readFile(path, 'utf8')
  return Object.entries(values).reduce(
    (document, [key, value]) => document.replaceAll(`{{${key}}}`, value),
    template,
  )
}

const sanitiseCode = (code: string | null): string =>
  (code ?? '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40) || 'unknown'
