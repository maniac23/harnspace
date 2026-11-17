import { describe, expect, it } from 'vitest'

import { responseHeaders } from '../../src/main/renderer-host/response-headers'

const POLICY = "default-src 'none'"

describe('the headers attached to a response', () => {
  it('always name the type and forbid sniffing', () => {
    const headers = responseHeaders({
      mime: 'text/javascript',
      pathname: '/assets/app.js',
      contentSecurityPolicy: POLICY,
    })

    expect(headers['Content-Type']).toBe('text/javascript')
    expect(headers['X-Content-Type-Options']).toBe('nosniff')
  })

  it('carry the policy on the document and never let it be cached', () => {
    const headers = responseHeaders({ mime: 'text/html', pathname: '/dashboard', contentSecurityPolicy: POLICY })

    expect(headers['Content-Security-Policy']).toBe(POLICY)
    expect(headers['Cache-Control']).toBe('no-store')
  })

  it('let a hashed asset be cached forever, and nothing else', () => {
    const asset = responseHeaders({
      mime: 'text/css',
      pathname: '/assets/index-abc.css',
      contentSecurityPolicy: POLICY,
    })
    const other = responseHeaders({ mime: 'text/css', pathname: '/error.css', contentSecurityPolicy: POLICY })

    expect(asset['Cache-Control']).toContain('immutable')
    expect(other['Cache-Control']).toBe('no-store')
  })
})
