import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import { net, protocol } from 'electron'

import { productionContentSecurityPolicy } from './csp'
import { RENDERER_HOST, resolveRequest, responseHeaders, type RequestFacts } from './protocol'

export const SCHEME = 'app'
export const RENDERER_ORIGIN = `app://${RENDERER_HOST}`
export const ERROR_PAGE_PATH = '/error.html'

/**
 * Electron sets `initiatorOrigin` on the request it hands the handler, but its
 * 45.x types still describe a plain `GlobalRequest` without it. The property is
 * named here once, so the gap is visible rather than worked around inline.
 */
type RequestWithInitiator = Request & { initiatorOrigin?: string }

/**
 * Registered before `app` is ready, because privileges cannot be granted later.
 * `standard` gives the scheme a tuple origin, which is what makes history
 * routing, relative URLs and the origin guard real rather than decorative.
 */
export function registerAppSchemePrivileges(): void {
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
 * leak the output directory is made in `resolveRequest`; this function only
 * reads bytes, attaches the policy and drops the body for a HEAD.
 */
export function handleAppScheme(outputRoot: string): void {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url)
    const facts: RequestFacts = {
      method: request.method,
      host: url.host,
      accept: request.headers.get('accept') ?? '',
      initiatorOrigin: (request as RequestWithInitiator).initiatorOrigin ?? null,
      pathname: url.pathname,
      rendererOrigin: RENDERER_ORIGIN,
    }

    const resolution = resolveRequest(facts, outputRoot)
    if (resolution.kind === 'not-found') return new Response(null, { status: 404 })

    const headers = responseHeaders({
      mime: resolution.mime,
      pathname: url.pathname,
      contentSecurityPolicy: productionContentSecurityPolicy,
    })

    if (request.method === 'HEAD') return new Response(null, { status: 200, headers })

    if (url.pathname === ERROR_PAGE_PATH) {
      return new Response(await renderErrorPage(resolution.path, url.searchParams), { status: 200, headers })
    }

    // `net.fetch` on a file URL resolves inside `app.asar`, which is the claim
    // the packaged end-to-end test exists to prove.
    const file = await net.fetch(pathToFileURL(resolution.path).toString())
    return new Response(file.body, { status: 200, headers })
  })
}

/**
 * The error page is script-free by design, so the failure it reports is
 * substituted into the file as it is served. `code` is a Chromium error number
 * or an Electron reason string; both are reduced to characters that cannot
 * carry markup.
 */
async function renderErrorPage(path: string, search: URLSearchParams): Promise<string> {
  const template = await readFile(path, 'utf8')
  const code = (search.get('code') ?? '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40) || 'unknown'
  const theme = search.get('theme') === 'dark' ? 'dark' : 'light'

  return template.replaceAll('{{code}}', code).replaceAll('{{theme}}', theme)
}
