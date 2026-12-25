import { changeTable, offsetInTable, readTable } from '@app/core'
import { markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import {
  ChangeSet,
  EditorState,
  type Extension,
  Prec,
  StateField,
  type Text,
  type Transaction,
} from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  type Rect,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'

import { bringsPictures } from './pictures'
import type { Surroundings } from './surroundings'
import { enterTable, TABLE_EVENT, TableGrid } from './table-grid'

const PARSING_TIME = 50
const MOST_CELLS = 10_000
const HOLD_BLOCKS = new Set(['Document', 'Blockquote', 'BulletList', 'OrderedList', 'ListItem'])

interface Range {
  readonly from: number
  readonly to: number
}

interface BlankLine {
  readonly from: number
  readonly insert: string
  readonly side: 'above' | 'below'
}

interface Shown {
  readonly beingTyped: Range | null
  readonly widgets: DecorationSet
}

class TableWidget extends WidgetType {
  readonly source: string
  readonly around: Surroundings

  constructor(source: string, around: Surroundings) {
    super()
    this.source = source
    this.around = around
  }

  override eq(other: TableWidget): boolean {
    return other.source === this.source && other.around === this.around
  }

  override toDOM(view: EditorView): HTMLElement {
    const grid = new TableGrid(view, this.around)
    grid.show(this.source)
    return grid.frame
  }

  override updateDOM(frame: HTMLElement, _view: EditorView, from: TableWidget): boolean {
    const grid = TableGrid.of(frame)
    if (!grid || from.around !== this.around) return false
    grid.show(this.source)
    return true
  }

  override coordsAt(frame: HTMLElement, offset: number): Rect | null {
    return TableGrid.of(frame)?.rectAt(offset) ?? null
  }

  override ignoreEvent(event: Event): boolean {
    return !bringsPictures(event)
  }
}

const parsedNow = (state: EditorState) =>
  ensureSyntaxTree(state, state.doc.length, PARSING_TIME) ?? syntaxTree(state)

function tablesIn(state: EditorState, tree: ReturnType<typeof syntaxTree>): Range[] {
  const found: Range[] = []
  tree.iterate({
    enter: ({ name, from, to, node }) => {
      if (name !== 'Table') return HOLD_BLOCKS.has(name)
      const end = state.doc.lineAt(to).to
      const start = state.doc.lineAt(from).from
      const isWholeLines =
        start === from || (node.parent?.name === 'Document' && isBlank(state.sliceDoc(start, from)))
      if (!isWholeLines) return false
      const table = readTable(state.sliceDoc(start, end))
      if (table && table.rows.length * table.width <= MOST_CELLS)
        found.push({ from: start, to: end })
      return false
    },
  })
  return found
}

const isWithin = ({ selection: { main } }: EditorState, { from, to }: Range) =>
  main.from <= to && main.to >= from

const isCompleted = (transaction: Transaction) =>
  transaction.isUserEvent(TABLE_EVENT) || transaction.isUserEvent('input.complete')

function beingTypedAfter(transaction: Transaction, before: Shown, tables: Range[]): Range | null {
  const { state, changes } = transaction
  const table = tables.find((one) => isWithin(state, one))
  if (!table || isCompleted(transaction)) return null
  if (before.beingTyped) return table
  if (!transaction.isUserEvent('input.type')) return null
  const shown = before.widgets.map(changes).iter(table.from)
  const wasShown = shown.value !== null && shown.from <= table.to
  return wasShown ? null : table
}

const isBlank = (text: string) => text.trim() === ''

function rangesOf(widgets: DecorationSet): Range[] {
  const ranges: Range[] = []
  widgets.between(0, Number.MAX_SAFE_INTEGER, (from, to) => {
    ranges.push({ from, to })
  })
  return ranges
}

const tableIn = (text: string, from: number): Range | undefined => {
  let found: Range | undefined
  markdownLanguage.parser.parse(text).iterate({
    enter: ({ name, from: start, to }) => {
      if (name === 'Table' && start === from) found = { from: start, to }
    },
  })
  return found
}

function wordsAbove(doc: Text, line: number): Range | null {
  let first = line
  while (first > 1 && !isBlank(doc.line(first - 1).text)) first -= 1
  return first === line ? null : { from: doc.line(first).from, to: doc.line(line - 1).to }
}

function wordsBelow(doc: Text, line: number): Range | null {
  const below = line < doc.lines ? doc.line(line + 1) : null
  return below && !isBlank(below.text) ? below : null
}

function apartFrom(table: Range, { changes, newDoc, startState }: Transaction): BlankLine[] {
  const { doc } = startState
  const from = changes.mapPos(table.from, -1)
  const to = changes.mapPos(table.to, 1)
  if (from >= to) return []
  const isNew = (before: Range | null) =>
    !before || changes.touchesRange(before.from, before.to) !== false
  const added: BlankLine[] = []
  const source = newDoc.sliceString(from, to)
  const first = newDoc.lineAt(from)
  const above = wordsAbove(newDoc, first.number)
  const aboveBefore = wordsAbove(doc, doc.lineAt(table.from).number)
  if (first.from < from) added.push({ from, insert: '\n\n', side: 'above' })
  else if (above && isNew(aboveBefore)) {
    const text = newDoc.sliceString(above.from, above.to)
    if (!aboveBefore || !tableIn(`${text}\n${source}`, text.length + 1))
      added.push({ from: above.to, insert: '\n', side: 'above' })
  }
  const last = newDoc.lineAt(to)
  const below = wordsBelow(newDoc, last.number)
  const belowBefore = wordsBelow(doc, doc.lineAt(table.to).number)
  if (last.to > to) added.push({ from: to, insert: '\n\n', side: 'below' })
  else if (below && isNew(belowBefore)) {
    const text = newDoc.sliceString(below.from, below.to)
    const read = tableIn(`${source}\n${text}`, 0)
    if (!belowBefore || !read || read.to > source.length)
      added.push({ from: below.from, insert: '\n', side: 'below' })
  }
  return added
}

const withoutDoubles = (added: BlankLine[]) =>
  added.filter(
    (one) =>
      one.side === 'below' ||
      !added.some(({ from, side }) => side === 'below' && from === one.from + 1),
  )

const isEditOfText = (transaction: Transaction) =>
  transaction.docChanged &&
  !transaction.isUserEvent(TABLE_EVENT) &&
  ['input', 'delete', 'move'].some((event) => transaction.isUserEvent(event))

function handOver({
  view,
  startState,
  state,
  selectionSet,
  focusChanged,
  docChanged,
  transactions,
  changes,
}: ViewUpdate): void {
  if (!selectionSet && !focusChanged && !docChanged) return
  const { from, to, head } = state.selection.main
  const isFocused = view.hasFocus
  const isAway = !isFocused && !view.contentDOM.contains(document.activeElement)
  const grids = TableGrid.allIn(view)
  for (const grid of grids) grid.mark(isAway ? from : 0, isAway ? to : 0)
  if (!isFocused) return
  const table = grids.find((one) => one.holds(from, to))
  if (!table || (from !== to && from <= table.start && to >= table.end)) return
  const isPointed = transactions.some((one) => one.isUserEvent('select.pointer'))
  const cameFrom = changes.mapPos(startState.selection.main.head)
  const isMove = from === to && selectionSet && !isPointed
  if (isMove && cameFrom < table.start && head === table.end)
    enterTable(view, table.start, table.start)
  else if (isMove && cameFrom > table.end && head === table.start)
    enterTable(view, table.end, table.end)
  else enterTable(view, from, to)
}

export function tables(around: Surroundings): Extension {
  const show = (state: EditorState, ranges: Range[], beingTyped: Range | null): Shown => ({
    beingTyped,
    widgets: Decoration.set(
      ranges
        .filter(({ from }) => from !== beingTyped?.from)
        .map(({ from, to }) => {
          const widget = new TableWidget(state.sliceDoc(from, to), around)
          return Decoration.replace({ widget, block: true }).range(from, to)
        }),
    ),
  })
  const shown = StateField.define<Shown>({
    create: (state) => show(state, tablesIn(state, parsedNow(state)), null),
    update: (before, transaction) => {
      const { state, startState, docChanged, selection } = transaction
      const isParsed = syntaxTree(startState) !== syntaxTree(state)
      if (!docChanged && !isParsed && !(selection && before.beingTyped)) return before
      const ranges = tablesIn(state, docChanged ? parsedNow(state) : syntaxTree(state))
      return show(state, ranges, beingTypedAfter(transaction, before, ranges))
    },
    provide: (field) => EditorView.decorations.from(field, ({ widgets }) => widgets),
  })
  const finishTyping = (view: EditorView): boolean => {
    const { state } = view
    const typed = state.field(shown).beingTyped
    if (typed?.to !== state.selection.main.head) return false
    const source = state.sliceDoc(typed.from, typed.to)
    const last = (readTable(source)?.rows.length ?? 1) - 1
    const edit = changeTable(source, 'rowBelow', last, 0)
    if (!edit) return false
    const { from, to, insert } = edit.change
    const next = source.slice(0, from) + insert + source.slice(to)
    view.dispatch({
      changes: { from: typed.from + from, to: typed.from + to, insert },
      selection: { anchor: typed.from + offsetInTable(next, { ...edit, caret: 0 }) },
      userEvent: 'input.complete',
    })
    return true
  }
  const makeRoom = (view: EditorView): void => {
    const { doc, selection } = view.state
    const line = doc.lineAt(selection.main.head)
    if (!selection.main.empty || !isBlank(line.text)) return
    const ranges = rangesOf(view.state.field(shown).widgets)
    const isBelow = ranges.some(({ to }) => to === line.from - 1)
    const isAbove = ranges.some(({ from }) => from === line.to + 1)
    if (!isBelow && !isAbove) return
    view.dispatch({
      changes: [
        ...(isBelow ? [{ from: line.from, insert: '\n' }] : []),
        ...(isAbove ? [{ from: line.to, insert: '\n' }] : []),
      ],
      selection: { anchor: selection.main.head + (isBelow ? 1 : 0) },
      userEvent: 'input',
    })
  }
  const stepInto =
    (side: 'above' | 'below') =>
    (view: EditorView): boolean => {
      const { main } = view.state.selection
      if (!main.empty) return false
      const isDown = side === 'above'
      const target = view.moveVertically(main, isDown).head
      const [low, high] = isDown ? [main.head, target] : [target, main.head]
      const passed = rangesOf(view.state.field(shown).widgets).filter(
        ({ from, to }) => from >= low && to <= high,
      )
      const table = isDown ? passed[0] : passed.at(-1)
      if (!table) return false
      const anchor = isDown ? table.from : table.to
      view.dispatch({ selection: { anchor }, scrollIntoView: true, userEvent: 'select' })
      return true
    }
  return [
    shown,
    Prec.high(
      keymap.of([
        { key: 'Enter', run: finishTyping },
        { key: 'ArrowDown', run: stepInto('above') },
        { key: 'ArrowUp', run: stepInto('below') },
      ]),
    ),
    EditorState.transactionFilter.of((transaction) => {
      if (!isEditOfText(transaction)) return transaction
      const { widgets } = transaction.startState.field(shown)
      const added = withoutDoubles(
        rangesOf(widgets).flatMap((table) => apartFrom(table, transaction)),
      )
      if (added.length === 0) return transaction
      if (transaction.isUserEvent('move.line')) return []
      const changes = ChangeSet.of(added, transaction.newDoc.length)
      const { head } = transaction.newSelection.main
      const isAfterTable = added.some(({ from, side }) => side === 'below' && from === head)
      const selection = transaction.newSelection.map(changes, isAfterTable ? 1 : -1)
      return [transaction, { changes, selection, sequential: true }]
    }),
    EditorView.domEventHandlers({
      compositionstart: (_event, view) => {
        makeRoom(view)
        return false
      },
    }),
    EditorView.updateListener.of(handOver),
  ]
}
