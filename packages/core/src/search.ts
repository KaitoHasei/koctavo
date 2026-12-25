import { withoutFences } from './links.ts'

const MARKS = /\p{M}/gu
const SNIPPET_BEFORE = 30
const SNIPPET_LENGTH = 120

export const searchable = (text: string) =>
  text.normalize('NFD').replace(MARKS, '').toLowerCase().replaceAll('đ', 'd')

export const termsOf = (query: string) => searchable(query).split(/\s+/).filter(Boolean)

const EACH_LINE = /(?<=\r\n|\n|\r(?!\n))/
const LETTER_GOES_ON = /^[\p{M}\uDC00-\uDFFF]/u
const CUT = '…'

const LINE_MARKS = /^\s*(?:>\s*|(?:#{1,6}|(?:[-*+]|\d+[.)]) \[[ xX]\]|[-*+])\s+)+/
const AS_WRITTEN = /\\([!-/:-@[-`{-~])|`([^`]+)`/g
const HELD = /\uE000(\d+)\uE001/g
const SHOWN_AS: readonly (readonly [RegExp, string])[] = [
  [/!?\[\[(?:[^[\]|]*\|)?([^[\]|]+)\]\]/g, '$1'],
  [/!?\[([^[\]]+)\]\((?:[^()\s]|\([^()\s]*\))*(?: [^()]*)?\)/g, '$1'],
  [/(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*]+)(?<=\S)\*(?!\*)/gu, '$1'],
  [/\*\*(?=[^\s*])([^*]+)(?<=\S)\*\*/g, '$1'],
  [/(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*]+)(?<=\S)\*(?!\*)/gu, '$1'],
  [/(?<![\p{L}\p{N}_])(__?)(?=[^\s_])([^_]+)(?<=\S)\1(?![\p{L}\p{N}_])/gu, '$2'],
  [/~~(?=[^\s~])([^~]+)(?<=\S)~~/g, '$1'],
  [/<u>([^<]+)<\/u>/g, '$1'],
]

function withoutMarks(line: string): string {
  const written: string[] = []
  const held = line
    .replace(LINE_MARKS, '')
    .replace(AS_WRITTEN, (_, escaped?: string, code?: string) => {
      written.push(escaped ?? code ?? '')
      return `\uE000${written.length - 1}\uE001`
    })
  return SHOWN_AS.reduce((text, [mark, shown]) => text.replace(mark, shown), held).replace(
    HELD,
    (mark, number: string) => written[Number(number)] ?? mark,
  )
}

function lineWith(text: string, term: string): string {
  let from = 0
  for (const line of text.split(EACH_LINE)) {
    if (searchable(line).includes(term)) {
      const isCode =
        withoutFences(text)
          .slice(from, from + line.length)
          .trim() === ''
      const plain = isCode ? line : withoutMarks(line)
      return (searchable(plain).includes(term) ? plain : line).trim()
    }
    from += line.length
  }
  return ''
}

function placeIn(line: string, term: string): { from: number; to: number } {
  const starts: number[] = []
  let plain = ''
  let at = 0
  for (const character of line) {
    const simple = searchable(character)
    starts.push(...Array.from(simple, () => at))
    plain += simple
    at += character.length
  }
  const found = plain.indexOf(term)
  return { from: starts[found] ?? 0, to: starts[found + term.length] ?? line.length }
}

function betweenLetters(line: string, at: number): number {
  let place = at
  while (place > 0 && LETTER_GOES_ON.test(line.slice(place))) place -= 1
  return place
}

function startNear(line: string, wanted: number, found: number): number {
  if (wanted <= 0) return 0
  const space = line.slice(wanted - 1, found).search(/\s/)
  return space === -1 ? betweenLetters(line, wanted) : wanted + space
}

function endNear(line: string, wanted: number, found: number): number {
  const space = line.slice(found, wanted + 1).search(/\s\S*$/)
  return space === -1 ? betweenLetters(line, wanted) : found + space
}

export function snippet(text: string, term: string): string {
  const line = lineWith(text, term)
  const found = placeIn(line, term)
  const start = startNear(line, found.from - SNIPPET_BEFORE, found.from)
  const room = SNIPPET_LENGTH - (start > 0 ? CUT.length : 0)
  const isWhole = line.length - start <= room
  const end = isWhole ? line.length : endNear(line, start + room - CUT.length, found.to)
  return (start > 0 ? CUT : '') + line.slice(start, end).trim() + (isWhole ? '' : CUT)
}

export function matches(name: string, query: string): boolean {
  const plain = searchable(name)
  return termsOf(query).every((term) => plain.includes(term))
}
