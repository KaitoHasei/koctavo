import { CompletionContext } from '@codemirror/autocomplete'
import { history, historyKeymap, moveLineUp, selectAll, undo } from '@codemirror/commands'
import { search, searchKeymap, SearchQuery, setSearchQuery } from '@codemirror/search'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { Transaction } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { fireEvent, getByRole } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { blockSource } from './completions'
import { fakeSurroundings } from './fake-surroundings'
import { takePictures } from './pictures'
import type { TableMenuRequest } from './surroundings'
import { tables } from './tables'

const TABLE = '| a | b |\n| --- | --- |\n| 1 | 2 |'
const opened = vi.fn<(request: TableMenuRequest) => void>()
const followed = vi.fn<(target: string) => void>()
let view: EditorView

function show(doc: string): void {
  view = new EditorView({
    doc,
    parent: document.body,
    extensions: [
      history(),
      markdown({ base: markdownLanguage, addKeymap: false }),
      tables(fakeSurroundings({ openTableMenu: opened, follow: followed })),
      search(),
      keymap.of([...historyKeymap, ...searchKeymap]),
      takePictures(() => Promise.resolve('p.png'), vi.fn()),
    ],
  })
}

const text = () => view.state.doc.toString()
const cells = () => [...view.contentDOM.querySelectorAll<HTMLElement>('th, td')]
const words = () => cells().map(({ textContent }) => textContent)
const inUse = () => cells().indexOf(document.activeElement as HTMLElement)

function cell(at: number): HTMLElement {
  const found = cells()[at]
  if (!found) throw new Error(`no cell ${at}`)
  return found
}

function write(at: number, typed: string): void {
  const place = cell(at)
  place.focus()
  place.textContent = typed
  document.getSelection()?.selectAllChildren(place)
  document.getSelection()?.collapseToEnd()
  fireEvent.input(place)
}

const press = (key: string, more: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more })

function type(insert: string, at = view.state.selection.main.head): void {
  view.dispatch({
    changes: { from: at, insert },
    selection: { anchor: at + insert.length },
    userEvent: 'input.type',
  })
}

beforeEach(() => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
})

afterEach(() => {
  view.destroy()
  opened.mockReset()
  followed.mockReset()
  vi.restoreAllMocks()
})

it('shows a table as a table even where the cursor is', () => {
  show(TABLE)
  view.focus()
  expect(words()).toEqual(['a', 'b', '1', '2'])
  expect(view.contentDOM.textContent).not.toContain('---')
  expect(text()).toBe(TABLE)
})

it('writes in the note what is typed in a cell, and keeps that cell on the page', () => {
  show(`x\n\n${TABLE}\n\ny`)
  const place = cell(2)
  write(2, 'mới ')
  write(2, 'mới | cũ')
  expect(text()).toBe(`x\n\n${TABLE.replace('1', 'mới \\| cũ')}\n\ny`)
  expect(cell(2)).toBe(place)
  expect(inUse()).toBe(2)
})

it('keeps the space just typed at the end of a cell', () => {
  show(TABLE)
  write(2, 'mới ')
  expect(cell(2).textContent).toBe('mới ')
})

it('writes in the second of two tables without touching the first', () => {
  show(`${TABLE}\n\n${TABLE}`)
  const place = cell(6)
  write(6, 'x')
  expect(text()).toBe(`${TABLE}\n\n${TABLE.replace('1', 'x')}`)
  expect(cell(6)).toBe(place)
})

it('goes from cell to cell with Tab, and past the last one adds a row', () => {
  show(TABLE)
  cell(0).focus()
  press('Tab')
  expect(inUse()).toBe(1)
  press('Tab', { shiftKey: true })
  press('Tab', { shiftKey: true })
  expect(inUse()).toBe(0)
  expect(text()).toBe(TABLE)
  cell(3).focus()
  press('Tab')
  expect(text()).toBe(`${TABLE}\n|  |  |`)
  expect(inUse()).toBe(4)
})

it('goes down with Enter, and below the last row adds one', () => {
  show(TABLE)
  cell(1).focus()
  press('Enter')
  expect(inUse()).toBe(3)
  press('Enter')
  expect(text()).toBe(`${TABLE}\n|  |  |`)
  expect(inUse()).toBe(5)
})

it('leaves the keys of a word being composed alone', () => {
  show(TABLE)
  cell(3).focus()
  press('Enter', { isComposing: true })
  expect(text()).toBe(TABLE)
})

it('pastes several lines as one', () => {
  show(TABLE)
  cell(2).focus()
  document.getSelection()?.collapse(cell(2).firstChild, 0)
  const clipboardData = { getData: () => 'x\r\ny\tz', types: ['text/plain'], files: [] }
  fireEvent.paste(cell(2), { clipboardData })
  const pasted = TABLE.replace('1', 'x y z1')
  expect(words()[2]).toBe('x y z1')
  expect(text()).toBe(pasted)
  expect(view.state.selection.main.head).toBe(pasted.indexOf('z1') + 1)
})

it('puts a pasted picture in the cell in use', async () => {
  show(TABLE)
  cell(2).focus()
  const picture = new File(['x'], 'x.png', { type: 'image/png' })
  const clipboardData = { getData: () => '', types: ['Files'], files: [picture] }
  fireEvent.paste(cell(2), { clipboardData })
  await vi.waitFor(() => {
    expect(words()[2]).toMatch(/^1?!\[\[p\.png\]\]1?$/)
  })
})

it('undoes from inside a cell, and stays in it', () => {
  show(TABLE)
  write(2, 'x')
  press('z', { ctrlKey: true })
  expect(text()).toBe(TABLE)
  expect(words()).toEqual(['a', 'b', '1', '2'])
  expect(inUse()).toBe(2)
})

it('returns to the cell of before when undoing takes away the row in use', () => {
  show(TABLE)
  cell(3).focus()
  press('Tab')
  press('z', { ctrlKey: true })
  expect(text()).toBe(TABLE)
  expect(inUse()).toBe(3)
})

it('follows a link from a cell', () => {
  show(TABLE.replace('1', '[[Kế hoạch]]'))
  cell(2).focus()
  press('Enter', { ctrlKey: true })
  expect(followed).toHaveBeenCalledWith('Kế hoạch')
  expect(text()).toContain('[[Kế hoạch]]')
})

it('offers the menu of a cell, does what is picked and returns to the table', () => {
  show(TABLE)
  cell(2).focus()
  press('F10', { shiftKey: true })
  const request = opened.mock.lastCall?.[0]
  expect(request?.alignment).toBe('left')
  expect(request?.can('deleteRow')).toBe(true)
  request?.run('deleteRow')
  request?.close()
  expect(text()).toBe('| a | b |\n| --- | --- |')
  expect(inUse()).toBe(0)
  fireEvent.contextMenu(cell(0))
  expect(opened.mock.lastCall?.[0].can('deleteRow')).toBe(false)
})

it('puts the cursor back in the text when the table is deleted', () => {
  show(`x\n\n${TABLE}\n\ny`)
  cell(2).focus()
  press('F10', { shiftKey: true })
  opened.mock.lastCall?.[0].run('deleteTable')
  opened.mock.lastCall?.[0].close()
  expect(text()).toBe('x\n\n\n\ny')
  expect(view.hasFocus).toBe(true)
  undo(view)
  expect(words()).toEqual(['a', 'b', '1', '2'])
})

it('adds a row and a column with the buttons', () => {
  show(TABLE)
  fireEvent.click(getByRole(view.dom, 'button', { name: 'Add row' }))
  fireEvent.click(getByRole(view.dom, 'button', { name: 'Add column' }))
  expect(words()).toEqual(['a', 'b', '', '1', '2', '', '', '', ''])
  expect(inUse()).toBe(2)
})

it('hands the cursor of the text to the cell it comes to, from above and from below', () => {
  show(`x\n${TABLE}\ny`.replace('\ny', '\n\ny'))
  view.focus()
  view.dispatch({ selection: { anchor: 0 } })
  view.dispatch({ selection: { anchor: 2 + TABLE.length }, userEvent: 'select' })
  expect(inUse()).toBe(0)
  view.focus()
  view.dispatch({ selection: { anchor: text().length } })
  view.dispatch({ selection: { anchor: 2 }, userEvent: 'select' })
  expect(inUse()).toBe(3)
})

it('keeps the words typed just below or just above a table out of it', () => {
  show(`\n${TABLE}\n`)
  type('sau', text().length)
  expect(text()).toBe(`\n${TABLE}\n\nsau`)
  expect(view.state.selection.main.head).toBe(text().length)
  type('- trước', 0)
  expect(text()).toBe(`- trước\n\n${TABLE}\n\nsau`)
  expect(view.state.selection.main.head).toBe(7)
  expect(words()).toEqual(['a', 'b', '1', '2'])
})

it('keeps the blank line between a table and the words around it', () => {
  const doc = `trước\n\n${TABLE}\n\nsau`
  show(doc)
  const end = doc.length - 3
  view.dispatch({ selection: { anchor: end } })
  view.dispatch({ changes: { from: end - 1, to: end }, userEvent: 'delete.backward' })
  expect(text()).toBe(doc)
  expect(view.state.selection.main.head).toBe(end)
  view.dispatch({ changes: { from: 5, to: 6 }, userEvent: 'delete.forward' })
  expect(text()).toBe(doc)
})

it('never joins a heading to the table beside it', () => {
  show(`# trước\n${TABLE}\n# sau`)
  view.dispatch({ changes: { from: 7, to: 8 }, userEvent: 'delete.forward' })
  expect(text()).toBe(`# trước\n\n${TABLE}\n# sau`)
  const after = text().length - 5
  view.dispatch({ changes: { from: after - 1, to: after }, userEvent: 'delete.backward' })
  expect(text()).toBe(`# trước\n\n${TABLE}\n\n# sau`)
})

it('adds nothing around a table when other words change, or the file does', () => {
  show(`# trước\n${TABLE}\n\nsau`)
  type('x', text().length)
  type('y', 2)
  expect(text()).toBe(`# ytrước\n${TABLE}\n\nsaux`)
  view.dispatch({
    changes: { from: text().length - 5, to: text().length - 4 },
    annotations: Transaction.remote.of(true),
  })
  expect(text()).toBe(`# ytrước\n${TABLE}\nsaux`)
})

it('lets the syntax be typed by hand, and shows the table at Enter with a row to fill', () => {
  show('')
  view.focus()
  for (const letter of '| a | b |\n| - | - |') type(letter)
  expect(cells()).toHaveLength(0)
  expect(view.hasFocus).toBe(true)
  press('Enter')
  expect(words()).toEqual(['a', 'b', '', ''])
  expect(inUse()).toBe(2)
})

it('shows a table typed by hand as soon as the cursor leaves it', () => {
  show('\n\n')
  for (const letter of '| a |\n| - |') type(letter)
  expect(cells()).toHaveLength(0)
  view.dispatch({ selection: { anchor: text().length } })
  expect(words()).toEqual(['a'])
})

it('takes a change of the file while a cell is in use', () => {
  show(TABLE)
  cell(3).focus()
  const at = TABLE.indexOf('1')
  view.dispatch({ changes: { from: at, to: at + 1, insert: 'khác' } })
  expect(words()).toEqual(['a', 'b', 'khác', '2'])
  expect(inUse()).toBe(3)
})

it('marks the cell that holds what was found', async () => {
  show(TABLE)
  const at = TABLE.indexOf('2')
  view.dispatch({ selection: { anchor: at, head: at + 1 } })
  expect(cells().map(({ className }) => className)).toEqual(['', '', '', 'cm-table-found'])
  view.focus()
  await vi.waitFor(() => {
    expect(document.querySelector('.cm-table-found')).toBeNull()
  })
})

it('leaves a table inside a list as it is written', () => {
  show(`- x\n\n  ${TABLE.replaceAll('\n', '\n  ')}`)
  expect(cells()).toHaveLength(0)
})

it.each(['a | b\n/', '- x\n  /'])('inserts a table apart from the words above, after %j', (doc) => {
  show(doc)
  view.focus()
  view.dispatch({ selection: { anchor: doc.length } })
  const template = '| ${Cột 1} | Cột 2 |\n| --- | --- |\n|  |  |\n'
  const source = blockSource([{ icon: () => null, label: 'Bảng', template, standsAlone: true }])
  const offered = source(new CompletionContext(view.state, doc.length, false))
  if (!offered || offered instanceof Promise) throw new Error('nothing offered')
  const option = offered.options[0]
  if (typeof option?.apply !== 'function') throw new Error('nothing to apply')
  option.apply(view, option, offered.from, doc.length)
  expect(words()).toEqual(['Cột 1', 'Cột 2', '', ''])
  expect(inUse()).toBe(0)
  expect(document.getSelection()?.toString()).toBe('Cột 1')
})

it.each([
  ['F3', {}],
  ['g', { ctrlKey: true }],
])(
  'goes on to the next words found with %s, from cell to cell and out of the table',
  (key, more) => {
    show(`${TABLE.replace('1', 'x1').replace('2', 'x2')}\n\nx3`)
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: 'x' })) })
    cell(2).focus()
    press(key, more)
    press(key, more)
    expect(inUse()).toBe(3)
    press(key, more)
    expect(view.hasFocus).toBe(true)
    expect(view.state.selection.main.from).toBe(text().length - 2)
  },
)

it('keeps a line moved up out of the table', () => {
  show(`${TABLE}\n\nsau`)
  view.dispatch({ selection: { anchor: text().length } })
  moveLineUp(view)
  expect(text()).toBe(`${TABLE}\n\nsau`)
})

it('keeps a heading that loses its mark, and words that gain a bar, out of the table', () => {
  show(`trước\nhai\n${TABLE}\n# sau`)
  const at = text().length - 3
  view.dispatch({ changes: { from: at - 1, to: at }, userEvent: 'delete.backward' })
  expect(text()).toBe(`trước\nhai\n${TABLE}\n\n#sau`)
  type(' |', 5)
  expect(text()).toBe(`trước |\nhai\n\n${TABLE}\n\n#sau`)
  expect(words()).toEqual(['a', 'b', '1', '2'])
})

it('keeps one blank line between two tables', () => {
  const doc = `${TABLE}\n\n${TABLE}`
  show(doc)
  const at = TABLE.length
  view.dispatch({ changes: { from: at, to: at + 1 }, userEvent: 'delete.backward' })
  expect(text()).toBe(doc)
})

it('leaves a table of too many cells as it is written', () => {
  show(`| a |\n|---|\n${'|'.repeat(1000)}\n${'x\n'.repeat(300)}`)
  expect(cells()).toHaveLength(0)
})

it('shows a table set in by a few spaces', () => {
  show(TABLE.replace(/^/gm, '  '))
  write(2, 'x')
  expect(text()).toBe(TABLE.replace('1', 'x').replace(/^/gm, '  '))
})

it('lets the whole note be selected when it is only a table', () => {
  show(TABLE)
  view.focus()
  selectAll(view)
  expect(view.hasFocus).toBe(true)
  expect(view.state.selection.main.to).toBe(TABLE.length)
})

it('undoes when the menu of the system asks for it', () => {
  show(TABLE)
  write(2, 'x')
  fireEvent(cell(2), new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true }))
  expect(text()).toBe(TABLE)
  fireEvent(cell(2), new InputEvent('beforeinput', { inputType: 'historyRedo', bubbles: true }))
  expect(text()).toBe(TABLE.replace('1', 'x'))
})
