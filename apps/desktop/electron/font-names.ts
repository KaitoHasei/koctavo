export const isFontName = (value: unknown): value is string =>
  typeof value === 'string' && /^[^\p{Cc}]{0,200}$/u.test(value)

export function sortedFonts(found: unknown): string[] {
  const names = Array.isArray(found) ? found.filter(isFontName).filter((name) => name !== '') : []
  return [...new Set(names)].sort((a, b) => a.localeCompare(b))
}
