import type { ChangeSpec, EditorState, Line } from '@codemirror/state'
import type { Command } from '@codemirror/view'

import { lineRoleAt } from './spans'

export const LINE_KINDS = [
  'heading1',
  'heading2',
  'heading3',
  'bullets',
  'numbers',
  'tasks',
] as const

export type LineKind = (typeof LINE_KINDS)[number]

interface Parts {
  readonly quote: string
  readonly indent: string
  readonly marker: string
  readonly task: string
  readonly heading: string
}

const PARTS =
  /^((?:[ \t]*>[ ]?)*)([ \t]*)(?:((?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$))(\[[ xX]\](?:[ \t]+|$))?)?(#{1,6}(?:[ \t]+|$))?/

function partsOf({ text }: Line): Parts {
  const [, quote = '', indent = '', marker = '', task = '', heading = ''] = PARTS.exec(text) ?? []
  return { quote, indent, marker, task, heading }
}

const isBlank = (line: Line) => line.text.slice(partsOf(line).quote.length).trim() === ''

function titleRuleBelow(state: EditorState, line: Line): Line | null {
  if (line.number === state.doc.lines) return null
  const below = state.doc.line(line.number + 1)
  return lineRoleAt(state, below.to) === 'title rule' ? below : null
}

function kindOf(state: EditorState, line: Line): LineKind | null {
  const { heading, marker, task } = partsOf(line)
  const rule = marker === '' ? titleRuleBelow(state, line) : null
  const level = rule ? (rule.text.includes('=') ? 1 : 2) : heading.trim().length
  if (level > 0) return LINE_KINDS.find((kind) => kind === `heading${level}`) ?? null
  if (marker === '') return null
  if (task !== '') return 'tasks'
  return /\d/.test(marker) ? 'numbers' : 'bullets'
}

const widthOf = (marker: string) => marker.trim().length + 1

function itemOf({ doc }: EditorState, line: Line): Line {
  const { quote, indent, marker } = partsOf(line)
  if (marker !== '' || indent === '') return line
  for (let number = line.number - 1; number > 0; number -= 1) {
    const above = doc.line(number)
    const parts = partsOf(above)
    if (parts.quote !== quote) return line
    if (isBlank(above)) continue
    if (parts.marker !== '' && parts.indent.length + widthOf(parts.marker) <= indent.length)
      return above
    if (parts.indent === '') return line
  }
  return line
}

function chosenLines(state: EditorState): Line[] {
  const { doc, selection } = state
  const found = new Map<number, Line>()
  for (const { from, to, empty } of selection.ranges) {
    const last = doc.lineAt(to)
    const end = !empty && last.from === to ? last.number - 1 : last.number
    for (let { number } = doc.lineAt(from); number <= end; number += 1) {
      const line = doc.line(number)
      if (lineRoleAt(state, line.to) !== 'words' || (!empty && isBlank(line))) continue
      const first = itemOf(state, line)
      found.set(first.number, first)
    }
  }
  return [...found.values()].sort((a, b) => a.number - b.number)
}

function sharedKind(state: EditorState, lines: readonly Line[]): LineKind | null {
  const [first, ...others] = lines.map((line) => kindOf(state, line))
  return first !== undefined && others.every((kind) => kind === first) ? first : null
}

export const lineKindIn = (state: EditorState) => sharedKind(state, chosenLines(state))

function numberAbove({ doc }: EditorState, line: Line): number {
  if (line.number === 1) return 0
  const [here, above] = [partsOf(line), partsOf(doc.line(line.number - 1))]
  const isBeside = above.quote === here.quote && above.indent === here.indent
  return isBeside && above.task === '' ? Number(/^\d+/.exec(above.marker)?.[0] ?? 0) : 0
}

function markOf(kind: LineKind, number: number): string {
  if (kind === 'bullets') return '- '
  if (kind === 'tasks') return '- [ ] '
  return kind === 'numbers' ? `${number}. ` : `${'#'.repeat(Number(kind.slice(-1)))} `
}

interface Item {
  readonly quote: string
  readonly indent: number
  readonly before: number
  readonly after: number
  readonly number: number
}

function changesFor(state: EditorState, lines: readonly Line[], kind: LineKind): ChangeSpec[] {
  const chosen = new Set(lines.map(({ number }) => number))
  const last = lines.at(-1)?.number ?? 0
  const isOff = sharedKind(state, lines) === kind
  const isList = !kind.startsWith('heading')
  const changes: ChangeSpec[] = []
  const items: Item[] = []

  for (let number = lines[0]?.number ?? 1; number <= state.doc.lines; number += 1) {
    const line = state.doc.line(number)
    if (!chosen.has(number) && isBlank(line)) continue
    const { quote, indent, marker, task, heading } = partsOf(line)
    let left: Item | undefined
    for (let item = items.at(-1); item; item = items.at(-1)) {
      if (item.quote === quote && item.before <= indent.length) break
      left = items.pop()
    }
    if (number > last && items.length === 0) break

    const start = line.from + quote.length
    const spaces = Math.max(indent.length, items.at(-1)?.after ?? 0)
    const moved = indent.includes('\t') ? indent : ' '.repeat(spaces)
    const isKept =
      !chosen.has(number) || (!isOff && kind !== 'numbers' && kindOf(state, line) === kind)
    const isSibling = left?.quote === quote && left.indent === indent.length
    const next = (isSibling ? (left?.number ?? 0) : numberAbove(state, line)) + 1
    const mark = isKept ? marker : isOff ? '' : markOf(kind, next)
    if (isKept) {
      if (moved !== indent) changes.push({ from: start, to: start + indent.length, insert: moved })
    } else {
      const margin = isList || isOff ? moved : ''
      const written = indent.length + marker.length + task.length + heading.length
      changes.push({ from: start, to: start + written, insert: margin + mark })
      const rule = marker === '' ? titleRuleBelow(state, line) : null
      if (rule) changes.push({ from: line.to, to: rule.to })
    }
    const staysItem = isKept ? marker !== '' : isList && !isOff
    if (staysItem)
      items.push({
        quote,
        indent: indent.length,
        before: indent.length + (marker === '' ? 2 : widthOf(marker)),
        after: moved.length + widthOf(mark.replace('[ ]', '')),
        number: !isKept && kind === 'numbers' ? next : 0,
      })
  }
  return changes
}

export const toggleLines =
  (kind: LineKind): Command =>
  (view) => {
    const { state } = view
    const changes = state.changes(changesFor(state, chosenLines(state), kind))
    if (changes.empty) return true
    const { anchor, head, empty } = state.selection.main
    const inward = anchor <= head ? 1 : -1
    view.dispatch({
      changes,
      selection: empty
        ? { anchor: changes.mapPos(head, 1) }
        : { anchor: changes.mapPos(anchor, inward), head: changes.mapPos(head, -inward) },
      userEvent: 'input.format',
    })
    return true
  }
