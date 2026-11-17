import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { resolveRequest, responseHeaders, type RequestFacts } from '../../src/main/protocol'

const RENDERER_ORIGIN = 'app://agent-hub'

let root: string

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'agent-hub-protocol-'))
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>Agent Hub</title>')
  writeFileSync(join(root, 'error.html'), '<!doctype html><title>Failed</title>')
  writeFileSync(join(root, 'foo.bar'), 'a skill name is not ours to constrain')
  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'assets/app.js'), 'export const x = 1')
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

function request(overrides: Partial<RequestFacts> = {}): RequestFacts {
  return {
    method: 'GET',
    host: 'agent-hub',
    accept: 'text/html,application/xhtml+xml',
    initiatorOrigin: null,
    pathname: '/dashboard',
    rendererOrigin: RENDERER_ORIGIN,
    ...overrides,
  }
}

describe('a request for a route', () => {
  it('is answered by the document so a path can be a route', () => {
    const resolution = resolveRequest(request(), root)

    expect(resolution.kind).toBe('index')
    if (resolution.kind !== 'index') throw new Error('unreachable')
    expect(resolution.path).toBe(join(root, 'index.html'))
    expect(resolution.mime).toBe('text/html')
  })

  it('gives the same document for a nested route', () => {
    const resolution = resolveRequest(request({ pathname: '/skills/my-skill' }), root)

    expect(resolution.kind).toBe('index')
  })
})

describe('a request for a file', () => {
  it('is served with the MIME type of its extension', () => {
    const resolution = resolveRequest(request({ pathname: '/assets/app.js', accept: '*/*' }), root)

    expect(resolution).toEqual({ kind: 'file', path: join(root, 'assets/app.js'), mime: 'text/javascript' })
  })

  it('serves a file whose name happens to contain a dot', () => {
    const resolution = resolveRequest(request({ pathname: '/foo.bar', accept: '*/*' }), root)

    expect(resolution.kind).toBe('file')
  })

  it('falls back to the document for a missing asset only when the client accepts html', () => {
    expect(resolveRequest(request({ pathname: '/assets/missing.js', accept: '*/*' }), root).kind).toBe('not-found')
    expect(resolveRequest(request({ pathname: '/assets/missing.js' }), root).kind).toBe('index')
  })

  it('is a 404 when there is no file and html is not accepted', () => {
    const resolution = resolveRequest(request({ pathname: '/assets/nope.css', accept: 'text/css' }), root)

    expect(resolution).toEqual({ kind: 'not-found' })
  })
})

describe('a request that is not ours', () => {
  it('is a 404 for a method other than GET or HEAD', () => {
    expect(resolveRequest(request({ method: 'POST' }), root).kind).toBe('not-found')
    expect(resolveRequest(request({ method: 'DELETE', pathname: '/index.html' }), root).kind).toBe('not-found')
  })

  it('is a 404 for another host', () => {
    expect(resolveRequest(request({ host: 'evil' }), root).kind).toBe('not-found')
  })

  it('is a 404 for an initiator that is not the renderer', () => {
    expect(resolveRequest(request({ initiatorOrigin: 'https://evil.example' }), root).kind).toBe('not-found')
  })

  it('is served for an initiator that is the renderer', () => {
    expect(resolveRequest(request({ initiatorOrigin: RENDERER_ORIGIN, pathname: '/assets/app.js', accept: '*/*' }), root).kind).toBe('file')
  })
})

describe('a path that escapes the output directory', () => {
  it('is a 404 when it climbs out with percent-encoded dots', () => {
    expect(resolveRequest(request({ pathname: '/%2e%2e/%2e%2e/etc/passwd' }), root).kind).toBe('not-found')
  })

  it('is a 404 when it contains a NUL', () => {
    expect(resolveRequest(request({ pathname: '/index.html%00.png' }), root).kind).toBe('not-found')
  })

  it('is a 404 for an undecodable percent escape', () => {
    expect(resolveRequest(request({ pathname: '/%E0%A4%A' }), root).kind).toBe('not-found')
  })
})

describe('the headers attached to a response', () => {
  const POLICY = "default-src 'none'"

  it('always name the type and forbid sniffing', () => {
    const headers = responseHeaders({ mime: 'text/javascript', pathname: '/assets/app.js', contentSecurityPolicy: POLICY })

    expect(headers['Content-Type']).toBe('text/javascript')
    expect(headers['X-Content-Type-Options']).toBe('nosniff')
  })

  it('carry the policy on the document and never let it be cached', () => {
    const headers = responseHeaders({ mime: 'text/html', pathname: '/dashboard', contentSecurityPolicy: POLICY })

    expect(headers['Content-Security-Policy']).toBe(POLICY)
    expect(headers['Cache-Control']).toBe('no-store')
  })

  it('let a hashed asset be cached forever, and nothing else', () => {
    const asset = responseHeaders({ mime: 'text/css', pathname: '/assets/index-abc.css', contentSecurityPolicy: POLICY })
    const other = responseHeaders({ mime: 'text/css', pathname: '/error.css', contentSecurityPolicy: POLICY })

    expect(asset['Cache-Control']).toContain('immutable')
    expect(other['Cache-Control']).toBe('no-store')
  })
})

describe('a HEAD request', () => {
  it('resolves exactly as the GET would, so the handler can drop the body', () => {
    expect(resolveRequest(request({ method: 'HEAD' }), root)).toEqual(resolveRequest(request(), root))
  })
})
