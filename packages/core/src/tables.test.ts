import { expect, it } from 'vitest'

import {
  cellText,
  changeTable,
  offsetInTable,
  placeInTable,
  readTable,
  type TableAction,
  type TableChange,
  writeCell,
} from './tables.ts'

const PLAIN = '| a | b |\n| --- | --- |\n| 1 | 2 |'

const after = (source: string, change: TableChange | null | undefined) =>
  change ? source.slice(0, change.from) + change.insert + source.slice(change.to) : null
const texts = (source: string) =>
  readTable(source)?.rows.map((cells) => cells.map(({ text }) => text))
const typed = (source: string, row: number, column: number, text: string) =>
  after(source, writeCell(source, row, column, text))
const changed = (source: string, action: TableAction, row: number, column: number) =>
  after(source, changeTable(source, action, row, column)?.change)

it('reads the cells of each row, with or without the outer bars', () => {
  expect(texts('| a | b |\n|-|-|\n1 | 2\n|| x |')).toEqual([
    ['a', 'b'],
    ['1', '2'],
    ['', 'x'],
  ])
})

it('reads an escaped bar as a bar, and an escaped backslash before a bar as the end of a cell', () => {
  expect(texts('| a \\| b | c |\n|-|-|\n| x \\\\| y |')).toEqual([
    ['a | b', 'c'],
    ['x \\\\', 'y'],
  ])
})

it('reads how each column is aligned', () => {
  expect(readTable('|a|b|c|d|\n|-|:-|:-:|-:|')?.alignments).toEqual([
    'left',
    'left',
    'center',
    'right',
  ])
})

it.each(['| a |', 'a\nb', '| a | b |\n| --- |', 'words\n| a |\n|---|'])(
  'reads no table in %j',
  (source) => {
    expect(readTable(source)).toBeNull()
  },
)

it('counts the cells the header does not announce', () => {
  expect(readTable('| a |\n|---|\n| 1 | 2 |')?.width).toBe(2)
})

it('writes one cell and leaves every other character as it was', () => {
  expect(typed('|a  |  b|\n|:-|-:|\n|  1| 2 |', 1, 0, 'mới')).toBe(
    '|a  |  b|\n|:-|-:|\n|  mới | 2 |',
  )
})

it('changes nothing when a cell keeps its words', () => {
  expect(writeCell(PLAIN, 1, 0, ' 1 ')).toBeNull()
  expect(writeCell('| a | b |\n|-|-|\n| 1 |', 1, 1, '')).toBeNull()
})

it('writes in an empty cell, and empties one', () => {
  expect(typed('||b|\n|-|-|', 0, 0, 'x')).toBe('| x |b|\n|-|-|')
  expect(texts(typed(PLAIN, 1, 0, '') ?? '')).toEqual([
    ['a', 'b'],
    ['', '2'],
  ])
})

it.each(['x | y', 'x \\| y', 'x \\\\| y', 'x \\', '\\', '|', '||', '\\|\\'])(
  'reads back %j as it was written, beside its neighbour',
  (text) => {
    for (const source of [PLAIN, '|a|b|\n|-|-|\n|1|2|', 'a|b\n-|-\n1|2'])
      expect(texts(typed(source, 1, 0, text) ?? '')).toEqual([
        ['a', 'b'],
        [text, '2'],
      ])
  },
)

it('puts bars around a row that had none, so that no words can end the table', () => {
  expect(typed('a | b\n--- | ---\n1 | 2', 1, 0, '- x')).toBe('a | b\n--- | ---\n| - x | 2 |')
  expect(typed('a | b\n--- | ---\n1 | 2', 0, 0, '')).toBe('|  | b |\n--- | ---\n1 | 2')
})

it('writes in a cell a short row did not have', () => {
  expect(typed('| a | b |\n|-|-|\n| 1 |', 1, 1, 'x')).toBe('| a | b |\n|-|-|\n| 1 | x |')
})

it('names a column the header did not announce, and keeps its cells', () => {
  const source = typed('| a |\n|---|\n| 1 | 2 |', 0, 1, 'b')
  expect(source).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |')
})

it('makes one line of several', () => {
  expect(cellText(' a \r\n b\n\nc ')).toBe('a b c')
})

it('adds a row where it is asked, and touches no other line', () => {
  const source = '|a|b|\n|-|-|\n|1|2|'
  expect(changed(source, 'rowBelow', 0, 0)).toBe('|a|b|\n|-|-|\n|  |  |\n|1|2|')
  expect(changed(source, 'rowAbove', 1, 0)).toBe('|a|b|\n|-|-|\n|  |  |\n|1|2|')
  expect(changed(source, 'rowBelow', 1, 1)).toBe('|a|b|\n|-|-|\n|1|2|\n|  |  |')
  expect(changeTable(source, 'rowBelow', 1, 1)).toMatchObject({ row: 2, column: 1 })
})

it('makes a new header of a row added above it', () => {
  expect(texts(changed(PLAIN, 'rowAbove', 0, 0) ?? '')).toEqual([
    ['', ''],
    ['a', 'b'],
    ['1', '2'],
  ])
})

it('adds a column on either side and keeps the alignment of the others', () => {
  const source = '| a | b |\n| ---: | --- |\n| 1 | 2 |'
  expect(changed(source, 'columnLeft', 0, 0)).toBe(
    '|  | a | b |\n| --- | ---: | --- |\n|  | 1 | 2 |',
  )
  expect(changed(source, 'columnRight', 0, 0)).toBe(
    '| a |  | b |\n| ---: | --- | --- |\n| 1 |  | 2 |',
  )
})

it('aligns one column by its mark alone', () => {
  expect(changed(PLAIN, 'alignRight', 1, 1)).toBe('| a | b |\n| --- | ---: |\n| 1 | 2 |')
  expect(changed(PLAIN, 'alignCenter', 0, 0)).toBe('| a | b |\n| :---: | --- |\n| 1 | 2 |')
  expect(changeTable(PLAIN, 'alignLeft', 0, 0)).toBeNull()
})

it('deletes a row; the next one becomes the header when the header goes', () => {
  expect(changed(PLAIN, 'deleteRow', 1, 0)).toBe('| a | b |\n| --- | --- |')
  expect(changeTable(PLAIN, 'deleteRow', 1, 0)).toMatchObject({ row: 0 })
  expect(changed(PLAIN, 'deleteRow', 0, 0)).toBe('| 1 | 2 |\n| --- | --- |')
})

it('deletes a column', () => {
  expect(changed(PLAIN, 'deleteColumn', 0, 1)).toBe('| a |\n| --- |\n| 1 |')
  expect(changeTable(PLAIN, 'deleteColumn', 0, 1)).toMatchObject({ column: 0 })
})

it('refuses to delete the last row or the last column, but deletes the table', () => {
  expect(changeTable('| a |\n|---|', 'deleteRow', 0, 0)).toBeNull()
  expect(changeTable('| a |\n|---|', 'deleteColumn', 0, 0)).toBeNull()
  expect(changed(PLAIN, 'deleteTable', 1, 1)).toBe('')
})

it('finds the cell of a place in the text, and the place of a cell', () => {
  const source = '| a \\| b | c |\n|-|-|\n|  | dài |'
  for (const place of [
    { row: 0, column: 0, caret: 4 },
    { row: 0, column: 1, caret: 0 },
    { row: 1, column: 0, caret: 0 },
    { row: 1, column: 1, caret: 2 },
  ])
    expect(placeInTable(source, offsetInTable(source, place))).toEqual(place)
  expect(placeInTable(source, 0)).toEqual({ row: 0, column: 0, caret: 0 })
  expect(placeInTable(source, source.length)).toEqual({ row: 1, column: 1, caret: 3 })
})
