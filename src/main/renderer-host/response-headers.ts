/**
 * Rule 8 and the `Cache-Control` half of rule 9. HTML is never cached, so a
 * relaunch after an update cannot pair an old shell with new chunks; hashed
 * assets under `/assets/` never change under the same name.
 */
export const responseHeaders = (options: {
  readonly mime: string
  readonly pathname: string
  readonly contentSecurityPolicy: string
}): Record<string, string> => {
  const headers: Record<string, string> = {
    'Content-Type': options.mime,
    'X-Content-Type-Options': 'nosniff',
  }

  if (options.mime === 'text/html') {
    headers['Content-Security-Policy'] = options.contentSecurityPolicy
    headers['Cache-Control'] = 'no-store'
    return headers
  }

  headers['Cache-Control'] = options.pathname.startsWith('/assets/')
    ? 'public, max-age=31536000, immutable'
    : 'no-store'
  return headers
}
