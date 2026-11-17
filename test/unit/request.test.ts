import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { resolveRequest, type RequestFacts, type RendererHost } from '../../src/main/renderer-host/request'

const RENDERER_ORIGIN = 'app://agent-hub'

let host: RendererHost

beforeAll(() => {
  const outputRoot = mkdtempSync(join(tmpdir(), 'agent-hub-request-'))
  writeFileSync(join(outputRoot, 'index.html'), '<!doctype html><title>Agent Hub</title>')
  writeFileSync(join(outputRoot, 'error.html'), '<!doctype html><title>Failed</title>')
  writeFileSync(join(outputRoot, 'foo.bar'), 'a skill name is not ours to constrain')
  mkdirSync(join(outputRoot, 'assets'))
  writeFileSync(join(outputRoot, 'assets/app.js'), 'export const x = 1')

  host = { outputRoot, origin: RENDERER_ORIGIN }
})

afterAll(() => {
  rmSync(host.outputRoot, { recursive: true, force: true })
})

const request = (overrides: Partial<RequestFacts> = {}): RequestFacts => ({
  method: 'GET',
  host: 'agent-hub',
  accept: 'text/html,application/xhtml+xml',
  initiatorOrigin: null,
  pathname: '/dashboard',
  ...overrides,
})

describe('a request for a route', () => {
  it('is answered by the document so a path can be a route', () => {
    const resolution = resolveRequest(request(), host)

    expect(resolution.kind).toBe('index')
    if (resolution.kind !== 'index') throw new Error('unreachable')
    expect(resolution.path).toBe(join(host.outputRoot, 'index.html'))
    expect(resolution.mime).toBe('text/html')
  })

  it('gives the same document for a nested route', () => {
    expect(resolveRequest(request({ pathname: '/skills/my-skill' }), host).kind).toBe('index')
  })
})

describe('a request for a file', () => {
  it('is served with the MIME type of its extension', () => {
    const resolution = resolveRequest(request({ pathname: '/assets/app.js', accept: '*/*' }), host)

    expect(resolution).toEqual({
      kind: 'file',
      path: join(host.outputRoot, 'assets/app.js'),
      mime: 'text/javascript',
    })
  })

  it('serves a file whose name happens to contain a dot', () => {
    expect(resolveRequest(request({ pathname: '/foo.bar', accept: '*/*' }), host).kind).toBe('file')
  })

  it('falls back to the document for a missing asset only when the client accepts html', () => {
    expect(resolveRequest(request({ pathname: '/assets/missing.js', accept: '*/*' }), host).kind).toBe('not-found')
    expect(resolveRequest(request({ pathname: '/assets/missing.js' }), host).kind).toBe('index')
  })

  it('is a 404 when there is no file and html is not accepted', () => {
    expect(resolveRequest(request({ pathname: '/assets/nope.css', accept: 'text/css' }), host)).toEqual({
      kind: 'not-found',
    })
  })
})

describe('a request that is not ours', () => {
  it('is a 404 for a method other than GET or HEAD', () => {
    expect(resolveRequest(request({ method: 'POST' }), host).kind).toBe('not-found')
    expect(resolveRequest(request({ method: 'DELETE', pathname: '/index.html' }), host).kind).toBe('not-found')
  })

  it('is a 404 for another host', () => {
    expect(resolveRequest(request({ host: 'evil' }), host).kind).toBe('not-found')
  })

  it('is a 404 for an initiator that is not the renderer', () => {
    expect(resolveRequest(request({ initiatorOrigin: 'https://evil.example' }), host).kind).toBe('not-found')
  })

  it('is served for an initiator that is the renderer', () => {
    const resolution = resolveRequest(
      request({ initiatorOrigin: RENDERER_ORIGIN, pathname: '/assets/app.js', accept: '*/*' }),
      host,
    )

    expect(resolution.kind).toBe('file')
  })
})

describe('a path that escapes the output directory', () => {
  it('is a 404 when it climbs out with percent-encoded dots', () => {
    expect(resolveRequest(request({ pathname: '/%2e%2e/%2e%2e/etc/passwd' }), host).kind).toBe('not-found')
  })

  it('is a 404 when it contains a NUL', () => {
    expect(resolveRequest(request({ pathname: '/index.html%00.png' }), host).kind).toBe('not-found')
  })

  it('is a 404 for an undecodable percent escape', () => {
    expect(resolveRequest(request({ pathname: '/%E0%A4%A' }), host).kind).toBe('not-found')
  })
})

describe('a HEAD request', () => {
  it('resolves exactly as the GET would, so the handler can drop the body', () => {
    expect(resolveRequest(request({ method: 'HEAD' }), host)).toEqual(resolveRequest(request(), host))
  })
})
