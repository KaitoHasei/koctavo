import {
  cellText,
  changeTable,
  offsetInTable,
  placeInTable,
  readTable,
  type TableAction,
  type TableChange,
  writeCell,
} from '@app/core'
import { redo, undo } from '@codemirror/commands'
import { type EditorView, runScopeHandlers } from '@codemirror/view'

import { type Caret, caretIn, isOnOuterLine, putCaret } from './caret'
import { followAtCursor } from './commands'
import { bringsPictures } from './pictures'
import type { Surroundings } from './surroundings'

export const TABLE_EVENT = 'input.type.table'
const FRAME = 'cm-table'
const FOUND = 'cm-table-found'

const grids = new WeakMap<Element, TableGrid>()

const IS_MAC = navigator.userAgent.includes('Mac OS X')

const isMod = (event: KeyboardEvent) => (IS_MAC ? event.metaKey : event.ctrlKey) && !event.altKey

function button(className: string, sign: string, label: string, onPress: () => void) {
  const made = document.createElement('button')
  made.type = 'button'
  made.tabIndex = -1
  made.className = className
  made.textContent = sign
  made.title = label
  made.setAttribute('aria-label', label)
  made.addEventListener('click', onPress)
  return made
}

export class TableGrid {
  readonly frame = document.createElement('div')
  readonly #table = document.createElement('table')
  readonly #view: EditorView
  readonly #around: Surroundings
  #source = ''

  constructor(view: EditorView, around: Surroundings) {
    this.#view = view
    this.#around = around
    const { frame } = this
    const { table: labels } = around.labels
    frame.className = FRAME
    const scroll = frame.appendChild(document.createElement('div'))
    scroll.className = 'cm-table-scroll'
    scroll.appendChild(this.#table)
    const menu = button('cm-table-more', '⋯', labels.menu, () => {
      const cell = this.#cellInUse()
      const { left, bottom } = menu.getBoundingClientRect()
      if (cell) this.#openMenu(cell, left, bottom)
    })
    frame.append(
      button('cm-table-add-column', '+', labels.addColumn, () => {
        this.#change('columnRight', 0, this.#width - 1)
      }),
      button('cm-table-add-row', '+', labels.addRow, () => {
        this.#change('rowBelow', this.#table.rows.length - 1, 0)
      }),
      menu,
    )
    grids.set(frame, this)
    this.#listen()
  }

  static of(frame: Element | null): TableGrid | undefined {
    return frame ? grids.get(frame) : undefined
  }

  static allIn(view: EditorView): TableGrid[] {
    return [...view.contentDOM.getElementsByClassName(FRAME)].flatMap(
      (frame) => grids.get(frame) ?? [],
    )
  }

  get start(): number {
    return this.#view.posAtDOM(this.frame)
  }

  get end(): number {
    return this.start + this.#source.length
  }

  get #width(): number {
    return this.#table.rows[0]?.cells.length ?? 0
  }

  holds(from: number, to: number): boolean {
    return from >= this.start && to <= this.end
  }

  show(source: string): void {
    const table = readTable(source)
    if (!table) return
    this.#source = source
    while (this.#table.rows.length > table.rows.length) this.#table.deleteRow(-1)
    table.rows.forEach((cells, rowNumber) => {
      const row = this.#table.rows[rowNumber] ?? this.#table.insertRow()
      while (row.cells.length > table.width) row.deleteCell(-1)
      while (row.cells.length < table.width) row.appendChild(this.#newCell(rowNumber))
      ;[...row.cells].forEach((cell, column) => {
        const text = cells[column]?.text ?? ''
        cell.style.textAlign = table.alignments[column] ?? 'left'
        if (cell.textContent.replace(/^[ \t]+|[ \t]+$/g, '') === text) return
        const caret = cell === document.activeElement ? caretIn(cell) : null
        cell.textContent = text
        if (caret) putCaret(cell, caret)
      })
    })
  }

  select(from: number, to: number, preventScroll: boolean): void {
    const start = placeInTable(this.#source, from - this.start)
    const end = placeInTable(this.#source, to - this.start)
    const cell = this.#cell(start.row, start.column)
    if (!cell) return
    const isOneCell = start.row === end.row && start.column === end.column
    cell.focus({ preventScroll })
    putCaret(cell, { from: start.caret, to: isOneCell ? end.caret : cell.textContent.length })
  }

  mark(from: number, to: number): void {
    const isHere = from !== to && this.holds(from, to)
    const place = isHere ? placeInTable(this.#source, from - this.start) : null
    const found = place && this.#cell(place.row, place.column)
    for (const cell of this.#table.querySelectorAll(`.${FOUND}`))
      if (cell !== found) cell.classList.remove(FOUND)
    found?.classList.add(FOUND)
  }

  rectAt(offset: number): DOMRect | null {
    const { row, column } = placeInTable(this.#source, offset)
    return this.#cell(row, column)?.getBoundingClientRect() ?? null
  }

  #newCell(row: number): HTMLTableCellElement {
    const cell = document.createElement(row === 0 ? 'th' : 'td')
    if (cell.tagName === 'TH') cell.scope = 'col'
    cell.setAttribute('contenteditable', 'plaintext-only')
    cell.tabIndex = -1
    return cell
  }

  #cell(row: number, column: number): HTMLTableCellElement | undefined {
    return this.#table.rows[row]?.cells[column]
  }

  #cellInUse(): HTMLTableCellElement | null {
    const { activeElement } = document
    return this.frame.contains(activeElement) ? this.#cellOf(activeElement) : null
  }

  #cellOf(target: EventTarget | null): HTMLTableCellElement | null {
    return target instanceof Element ? target.closest('th, td') : null
  }

  #placeOf(cell: HTMLTableCellElement) {
    const row = cell.parentElement instanceof HTMLTableRowElement ? cell.parentElement.rowIndex : 0
    return { row, column: cell.cellIndex }
  }

  #listen(): void {
    const { frame } = this
    const onCell = <Name extends keyof HTMLElementEventMap>(
      name: Name,
      act: (cell: HTMLTableCellElement, event: HTMLElementEventMap[Name]) => void,
    ) => {
      frame.addEventListener(name, (event) => {
        const cell = this.#cellOf(event.target)
        if (cell) act(cell, event)
      })
    }
    frame.addEventListener('mousedown', (event) => {
      if (!this.#cellOf(event.target)) event.preventDefault()
    })
    onCell('focusin', (cell) => {
      const { from, to } = this.#view.state.selection.main
      const { row, column } = this.#placeOf(cell)
      const at = this.holds(from, to) ? placeInTable(this.#source, from - this.start) : null
      if (at?.row !== row || at.column !== column) this.#remember(cell)
    })
    onCell('input', (cell) => {
      this.#write(cell)
    })
    onCell('beforeinput', (cell, event) => {
      this.#beforeInput(cell, event)
    })
    onCell('paste', (cell, event) => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (bringsPictures(event)) {
        this.#remember(cell)
        return
      }
      event.preventDefault()
      if (text === '') return
      const { from, to } = caretIn(cell)
      const before = cell.textContent
      const pasted = cellText(text).replaceAll('\t', ' ')
      cell.textContent = before.slice(0, from) + pasted + before.slice(to)
      putCaret(cell, { from: from + pasted.length, to: from + pasted.length })
      this.#write(cell)
    })
    onCell('keydown', (cell, event) => {
      if (event.isComposing) return
      if (this.#onKey(cell, event)) event.preventDefault()
    })
    onCell('contextmenu', (cell, event) => {
      event.preventDefault()
      this.#openMenu(cell, event.clientX, event.clientY)
    })
  }

  #beforeInput(cell: HTMLTableCellElement, event: InputEvent): void {
    const { inputType } = event
    if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') event.preventDefault()
    if (inputType !== 'historyUndo' && inputType !== 'historyRedo') return
    event.preventDefault()
    this.#remember(cell)
    if (inputType === 'historyUndo') undo(this.#view)
    else redo(this.#view)
    returnToText(this.#view)
  }

  #write(cell: HTMLTableCellElement): void {
    const { row, column } = this.#placeOf(cell)
    const change = writeCell(this.#source, row, column, cell.textContent)
    if (change) this.#apply(change, row, column, this.#caretInWords(cell).from)
  }

  #caretInWords(cell: HTMLTableCellElement): Caret {
    const { from, to } = caretIn(cell)
    const margin = cell.textContent.length - cell.textContent.trimStart().length
    return { from: Math.max(0, from - margin), to: Math.max(0, to - margin) }
  }

  #apply(change: TableChange, row: number, column: number, caret: number): void {
    const { start } = this
    const next = this.#source.slice(0, change.from) + change.insert + this.#source.slice(change.to)
    this.#view.dispatch({
      changes: { from: start + change.from, to: start + change.to, insert: change.insert },
      selection: { anchor: start + offsetInTable(next, { row, column, caret }) },
      userEvent: TABLE_EVENT,
    })
  }

  #change(action: TableAction, row: number, column: number): void {
    if (!this.frame.isConnected) return
    const edit = changeTable(this.#source, action, row, column)
    if (!edit) return
    this.#apply(edit.change, edit.row, edit.column, 0)
    returnToText(this.#view)
  }

  #remember(cell: HTMLTableCellElement): void {
    const { row, column } = this.#placeOf(cell)
    const { from, to } = this.#caretInWords(cell)
    const offset = (caret: number) =>
      this.start + offsetInTable(this.#source, { row, column, caret })
    this.#view.dispatch({ selection: { anchor: offset(from), head: offset(to) } })
  }

  #runInText(cell: HTMLTableCellElement, event: KeyboardEvent): void {
    this.#remember(cell)
    runScopeHandlers(this.#view, event, 'editor')
    if (
      this.#view.contentDOM.contains(document.activeElement) ||
      document.activeElement === document.body
    )
      returnToText(this.#view)
  }

  #openMenu(cell: HTMLTableCellElement, x: number, y: number): void {
    const { row, column } = this.#placeOf(cell)
    this.#remember(cell)
    this.#around.openTableMenu({
      at: { x, y },
      alignment: readTable(this.#source)?.alignments[column] ?? 'left',
      can: (action) => changeTable(this.#source, action, row, column) !== null,
      run: (action) => {
        this.#change(action, row, column)
      },
      close: () => {
        returnToText(this.#view)
      },
    })
  }

  #onKey(cell: HTMLTableCellElement, event: KeyboardEvent): boolean {
    const { key, shiftKey } = event
    if (key === 'F10' && shiftKey) {
      const { left, bottom } = cell.getBoundingClientRect()
      this.#openMenu(cell, left, bottom)
      return true
    }
    if (isMod(event) && key === 'Enter') {
      this.#remember(cell)
      followAtCursor(this.#around.follow)(this.#view)
      return true
    }
    if (key === 'F3' || (isMod(event) && /^[zyfg]$/i.test(key))) {
      this.#runInText(cell, event)
      return true
    }
    if (isMod(event) && key.toLowerCase() === 'a') return this.#selectAll(cell, event)
    if (event.ctrlKey || event.metaKey || event.altKey) return false
    if (key === 'Tab') return this.#toNeighbour(cell, shiftKey ? -1 : 1)
    if (key === 'Enter') return this.#toNextRow(cell)
    return !shiftKey && this.#onArrow(cell, key)
  }

  #selectAll(cell: HTMLTableCellElement, event: KeyboardEvent): boolean {
    const { from, to } = caretIn(cell)
    const { length } = cell.textContent
    if (from === 0 && to === length) {
      runScopeHandlers(this.#view, event, 'editor')
      this.#view.focus()
    } else putCaret(cell, { from: 0, to: length })
    return true
  }

  #enter(row: number, column: number, caret: 'start' | 'end'): boolean {
    const cell = this.#cell(row, column)
    if (!cell) return false
    const at = caret === 'start' ? 0 : cell.textContent.length
    cell.focus()
    putCaret(cell, { from: at, to: at })
    return true
  }

  #toNeighbour(cell: HTMLTableCellElement, step: 1 | -1): boolean {
    const { row, column } = this.#placeOf(cell)
    const next = row * this.#width + column + step
    if (next < 0) return true
    const nextRow = Math.floor(next / this.#width)
    if (!this.#enter(nextRow, next % this.#width, 'end')) this.#change('rowBelow', row, 0)
    return true
  }

  #toNextRow(cell: HTMLTableCellElement): boolean {
    const { row, column } = this.#placeOf(cell)
    if (!this.#enter(row + 1, column, 'end')) this.#change('rowBelow', row, column)
    return true
  }

  #onArrow(cell: HTMLTableCellElement, key: string): boolean {
    const { from, to } = caretIn(cell)
    if (from !== to) return false
    const { row, column } = this.#placeOf(cell)
    const place = row * this.#width + column
    const last = this.#table.rows.length * this.#width - 1
    if (key === 'ArrowUp' && isOnOuterLine(cell, 'first'))
      return this.#enter(row - 1, column, 'end') || this.#leave('above')
    if (key === 'ArrowDown' && isOnOuterLine(cell, 'last'))
      return this.#enter(row + 1, column, 'end') || this.#leave('below')
    if (key === 'ArrowLeft' && from === 0)
      return place === 0 ? this.#leave('above') : this.#toNeighbour(cell, -1)
    if (key === 'ArrowRight' && from === cell.textContent.length) {
      if (place === last) return this.#leave('below')
      const next = place + 1
      return this.#enter(Math.floor(next / this.#width), next % this.#width, 'start')
    }
    return false
  }

  #leave(side: 'above' | 'below'): boolean {
    const view = this.#view
    const { start, end } = this
    const isAtTheEdge = side === 'above' ? start === 0 : end === view.state.doc.length
    const edge = side === 'above' ? start : end
    const beyond = side === 'above' ? Math.max(0, start - 1) : end + 1
    view.dispatch({
      ...(isAtTheEdge ? { changes: { from: edge, insert: '\n' }, userEvent: 'input' } : {}),
      selection: { anchor: beyond },
      scrollIntoView: true,
    })
    view.focus()
    return true
  }
}

export function enterTable(
  view: EditorView,
  from: number,
  to: number,
  { preventScroll } = { preventScroll: true },
): boolean {
  const grid = TableGrid.allIn(view).find((one) => one.holds(from, to))
  grid?.select(from, to, preventScroll)
  return grid !== undefined
}

function returnToText(view: EditorView): void {
  const { from, to } = view.state.selection.main
  if (!enterTable(view, from, to, { preventScroll: false })) view.focus()
}
