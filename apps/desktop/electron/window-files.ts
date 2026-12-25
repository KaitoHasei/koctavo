import { extname, join, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

export const WINDOW_ORIGIN = 'app://window'

export const CONTENT_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' app://vault",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

export function windowFile(root: string, url: string): { path: string; type: string } | null {
  if (!URL.canParse(url)) return null
  const { host, protocol, pathname } = new URL(url)
  if (`${protocol}//${host}` !== WINDOW_ORIGIN) return null
  const type = TYPES[extname(pathname)]
  if (type === undefined || /%(?![\da-f]{2})/i.test(pathname)) return null
  const path = join(root, decodeURIComponent(pathname))
  return path.startsWith(root + sep) ? { path, type } : null
}
