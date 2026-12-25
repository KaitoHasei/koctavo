const MARK = '\uFEFF'
const ENDING = /\r\n?|\n/g

const linesOf = (text: string) => text.split(/\r\n?|\n/)

function mostCommon(endings: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const ending of endings) counts.set(ending, (counts.get(ending) ?? 0) + 1)
  return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0] ?? '\n'
}

function sharedStart(a: readonly string[], b: readonly string[], most: number): number {
  let shared = 0
  while (shared < most && a[shared] === b[shared]) shared += 1
  return shared
}

export const forEditing = (stored: string) =>
  linesOf(stored.startsWith(MARK) ? stored.slice(1) : stored).join('\n')

export function forStoring(edited: string, stored: string): string {
  const mark = stored.startsWith(MARK) ? MARK : ''
  const endings = stored.match(ENDING) ?? []
  const usual = mostCommon(endings)
  const before = linesOf(stored.slice(mark.length))
  const after = linesOf(edited)
  const shorter = Math.min(before.length, after.length)
  const start = sharedStart(before, after, shorter)
  const end = sharedStart(before.toReversed(), after.toReversed(), shorter - start)
  const shift = before.length - after.length
  const endingOf = (line: number) => {
    if (line < start) return endings[line] ?? usual
    return line >= after.length - end ? (endings[line + shift] ?? usual) : usual
  }
  return (
    mark +
    after
      .map((line, number) => (number === after.length - 1 ? line : line + endingOf(number)))
      .join('')
  )
}
