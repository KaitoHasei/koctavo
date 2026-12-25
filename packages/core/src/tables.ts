export type Alignment = 'left' | 'center' | 'right'

export interface TableCell {
  readonly from: number
  readonly to: number
  readonly text: string
}

export interface Table {
  readonly width: number
  readonly rows: readonly (readonly TableCell[])[]
  readonly alignments: readonly Alignment[]
}

export interface TableChange {
  readonly from: number
  readonly to: number
  readonly insert: string
}

export interface TablePlace {
  readonly row: number
  readonly column: number
  readonly caret: number
}

export interface TableEdit {
  readonly change: TableChange
  readonly row: number
  readonly column: number
}

export type TableAction =
  | 'rowAbove'
  | 'rowBelow'
  | 'columnLeft'
  | 'columnRight'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'deleteRow'
  | 'deleteColumn'
  | 'deleteTable'

interface Line {
  readonly from: number
  readonly to: number
  readonly text: string
}

const DELIMITER = /^\s*\|?(\s*:?-+:?\s*\|)+(\s*:?-+:?\s*)?$/
const MARKS: Record<Alignment, string> = { left: '---', center: ':---:', right: '---:' }
const ALIGNED: Partial<Record<TableAction, Alignment>> = {
  alignLeft: 'left',
  alignCenter: 'center',
  alignRight: 'right',
}

const escaped = (text: string) =>
  text.replace(/(\\*)\|/g, (_, before: string) => `${before}${before}\\|`)

const unescaped = (source: string) =>
  source.replace(
    /(\\*)\|/g,
    (_, before: string) => `${before.slice(0, Math.floor(before.length / 2))}|`,
  )

export const cellText = (typed: string) =>
  typed.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ').replace(/^[ \t]+|[ \t]+$/g, '')

function barsIn(text: string): number[] {
  const bars: number[] = []
  let isEscaped = false
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === '|' && !isEscaped) bars.push(at)
    isEscaped = !isEscaped && text[at] === '\\'
  }
  return bars
}

function cellsIn({ text, from }: Line): TableCell[] {
  const bars = barsIn(text)
  const starts = [0, ...bars.map((bar) => bar + 1)]
  const ends = [...bars, text.length]
  const cells: TableCell[] = []
  starts.forEach((start, index) => {
    const end = ends[index] ?? text.length
    const inside = text.slice(start, end)
    const words = inside.replace(/^[ \t]+|[ \t]+$/g, '')
    const isOutside = index === 0 || index === starts.length - 1
    if (words === '' && isOutside) return
    const margin = words === '' ? Math.min(1, inside.length) : inside.search(/[^ \t]/)
    const at = from + start + margin
    cells.push({ from: at, to: at + words.length, text: unescaped(words) })
  })
  return cells
}

function linesOf(source: string): Line[] {
  let from = 0
  return source.split('\n').map((text) => {
    const line = { from, to: from + text.length, text }
    from = line.to + 1
    return line
  })
}

const lineOfRow = (row: number) => (row === 0 ? 0 : row + 1)

function alignmentOf({ text }: TableCell): Alignment {
  if (!text.endsWith(':')) return 'left'
  return text.startsWith(':') ? 'center' : 'right'
}

export function readTable(source: string): Table | null {
  const [head, delimiter, ...body] = linesOf(source)
  if (!head || !delimiter || !DELIMITER.test(delimiter.text)) return null
  const marks = cellsIn(delimiter)
  const rows = [head, ...body].map(cellsIn)
  if (rows[0]?.length !== marks.length) return null
  const width = rows.reduce((most, { length }) => Math.max(most, length), 0)
  const alignments = Array.from({ length: width }, (_, column) => {
    const mark = marks[column]
    return mark ? alignmentOf(mark) : 'left'
  })
  return { width, rows, alignments }
}

const written = (texts: readonly string[]) => `| ${texts.map(escaped).join(' | ')} |`

const textsOf = (cells: readonly TableCell[], width: number) =>
  Array.from({ length: width }, (_, column) => cells[column]?.text ?? '')

const allTexts = ({ rows, width }: Table) => rows.map((cells) => textsOf(cells, width))

function rebuilt(
  source: string,
  [head = [], ...body]: readonly (readonly string[])[],
  alignments: readonly Alignment[],
): TableChange {
  const marks = `| ${alignments.map((alignment) => MARKS[alignment]).join(' | ')} |`
  const insert = [written(head), marks, ...body.map(written)].join('\n')
  return { from: 0, to: source.length, insert }
}

function isBetweenBars(text: string): boolean {
  const bars = barsIn(text)
  const [first] = bars
  const last = bars.at(-1)
  if (first === undefined || last === undefined || first === last) return false
  return text.slice(0, first).trim() === '' && text.slice(last + 1).trim() === ''
}

export function writeCell(
  source: string,
  row: number,
  column: number,
  typed: string,
): TableChange | null {
  const table = readTable(source)
  const cells = table?.rows[row]
  const line = linesOf(source)[lineOfRow(row)]
  if (!table || !cells || !line || column >= table.width) return null
  const text = cellText(typed)
  const cell = cells[column]
  if ((cell?.text ?? '') === text) return null
  if (cell && isBetweenBars(line.text)) {
    const before = /[ \t]/.test(source.charAt(cell.from - 1)) ? '' : ' '
    const after = /[ \t]/.test(source.charAt(cell.to)) ? '' : ' '
    return { from: cell.from, to: cell.to, insert: `${before}${escaped(text)}${after}` }
  }
  if (row === 0 && !cell) {
    const texts = allTexts(table).map((one, index) => (index === 0 ? one.with(column, text) : one))
    return rebuilt(source, texts, table.alignments)
  }
  const width = row === 0 ? cells.length : table.width
  const { from, to } = line
  return { from, to, insert: written(textsOf(cells, width).with(column, text)) }
}

function align(source: string, table: Table, column: number, to: Alignment): TableChange | null {
  if (table.alignments[column] === to) return null
  const delimiter = linesOf(source)[1]
  const mark = delimiter && cellsIn(delimiter)[column]
  if (mark) return { from: mark.from, to: mark.to, insert: MARKS[to] }
  return rebuilt(source, allTexts(table), table.alignments.with(column, to))
}

function addRow(source: string, table: Table, row: number): TableChange | null {
  const blank = textsOf([], table.width)
  if (row === 0) return rebuilt(source, [blank, ...allTexts(table)], table.alignments)
  const above = linesOf(source)[row]
  return above ? { from: above.to, to: above.to, insert: `\n${written(blank)}` } : null
}

function deleteRow(source: string, table: Table, row: number): TableChange | null {
  if (table.rows.length === 1) return null
  if (row === 0) return rebuilt(source, allTexts(table).slice(1), table.alignments)
  const line = linesOf(source)[lineOfRow(row)]
  return line ? { from: line.from - 1, to: line.to, insert: '' } : null
}

const addColumn = (source: string, table: Table, column: number) =>
  rebuilt(
    source,
    allTexts(table).map((texts) => texts.toSpliced(column, 0, '')),
    table.alignments.toSpliced(column, 0, 'left'),
  )

const deleteColumn = (source: string, table: Table, column: number) =>
  table.width === 1
    ? null
    : rebuilt(
        source,
        allTexts(table).map((texts) => texts.toSpliced(column, 1)),
        table.alignments.toSpliced(column, 1),
      )

export function changeTable(
  source: string,
  action: TableAction,
  row: number,
  column: number,
): TableEdit | null {
  const table = readTable(source)
  if (!table) return null
  const alignment = ALIGNED[action]
  if (alignment) return edit(align(source, table, column, alignment), row, column)
  switch (action) {
    case 'rowAbove':
      return edit(addRow(source, table, row), row, column)
    case 'rowBelow':
      return edit(addRow(source, table, row + 1), row + 1, column)
    case 'columnLeft':
      return edit(addColumn(source, table, column), row, column)
    case 'columnRight':
      return edit(addColumn(source, table, column + 1), row, column + 1)
    case 'deleteRow':
      return edit(deleteRow(source, table, row), Math.min(row, table.rows.length - 2), column)
    case 'deleteColumn':
      return edit(deleteColumn(source, table, column), row, Math.min(column, table.width - 2))
    default:
      return edit({ from: 0, to: source.length, insert: '' }, 0, 0)
  }
}

const edit = (change: TableChange | null, row: number, column: number): TableEdit | null =>
  change && { change, row, column }

export function placeInTable(source: string, offset: number): TablePlace {
  const lines = linesOf(source)
  const found = lines.findIndex(({ to }) => offset <= to)
  const number = found === -1 ? lines.length - 1 : found
  const row = Math.max(0, number - 1)
  const line = lines[lineOfRow(row)]
  const cells = line ? cellsIn(line) : []
  const inside = cells.findIndex(({ to }) => offset <= to)
  const column = inside === -1 ? Math.max(0, cells.length - 1) : inside
  const cell = cells[column]
  const caret = cell ? unescaped(source.slice(cell.from, Math.min(offset, cell.to))).length : 0
  return { row, column, caret }
}

export function offsetInTable(source: string, { row, column, caret }: TablePlace): number {
  const line = linesOf(source)[lineOfRow(row)]
  if (!line) return source.length
  const cell = cellsIn(line)[column]
  return cell ? cell.from + escaped(cell.text.slice(0, caret)).length : line.to
}
