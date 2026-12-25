import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

const TABLE = '| Việc | Giá |\n| --- | ---: |\n| Vé | 100 |'

let place: Place
let app: ElectronApplication
let page: Page

const file = () => readFile(join(place.root, 'Chi phí.md'), 'utf8')
const text = () => page.getByRole('textbox', { name: 'Nội dung ghi chú' })
const cell = (name: string) => text().locator('th, td').filter({ hasText: name })

async function open(content: string): Promise<void> {
  await writeFile(join(place.root, 'Chi phí.md'), content)
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await page.getByRole('treeitem', { name: 'Chi phí', exact: true }).click()
  await expect(text()).toBeVisible()
}

async function photograph(name: string): Promise<void> {
  const folder = process.env.KOCTAVO_PICTURES
  if (!folder) return
  await mkdir(folder, { recursive: true })
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.screenshot({ path: join(folder, `${name}-${colorScheme}.png`) })
  }
}

test.beforeEach(async () => {
  place = await newPlace()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('a table is made and filled without its syntax', async () => {
  await open('')
  await text().click()
  await page.keyboard.type('/bang')
  await page.getByRole('option', { name: 'Bảng' }).click()
  await expect(text().getByRole('columnheader')).toHaveText(['Cột 1', 'Cột 2'])
  for (const words of ['Việc', 'Giá | đồng', 'Vé tàu', '100', 'Phở', '50']) {
    await page.keyboard.type(words)
    await page.keyboard.press('Tab')
    if (words === 'Việc') await page.keyboard.press('Control+a')
  }
  const filled = '| Việc | Giá \\| đồng |\n| --- | --- |\n| Vé tàu | 100 |\n| Phở | 50 |\n|  |  |\n'
  await expect.poll(file).toBe(filled)
  await photograph('filled')
  for (let undone = 0; undone < 3; undone += 1) await page.keyboard.press('Control+z')
  await expect.poll(file).not.toBe(filled)
  for (let redone = 0; redone < 3; redone += 1) await page.keyboard.press('Control+y')
  await expect.poll(file).toBe(filled)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.type('sau bảng')
  await expect.poll(file).toBe(`${filled}\nsau bảng`)
})

test('a click writes in a cell, and the arrows enter and leave the table', async () => {
  await open(`đầu\n\n${TABLE}\n\ncuối`)
  await cell('Vé').click()
  await page.keyboard.press('End')
  await page.keyboard.type(' tàu')
  await expect.poll(file).toBe(`đầu\n\n${TABLE.replace('Vé', 'Vé tàu')}\n\ncuối`)
  await page.keyboard.press('ArrowRight')
  await expect(cell('100')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(cell('Giá')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(text()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(cell('Việc')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(text()).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(cell('100')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.type('x')
  await expect.poll(file).toMatch(/\| 100 \|\n\nx\ncuối$/)
})

test('a long cell is walked line by line before the arrows leave it', async () => {
  await open(`${TABLE.replace('Vé', 'chữ dài '.repeat(60).trim())}\n`)
  await cell('chữ dài').click({ position: { x: 20, y: 12 } })
  await page.keyboard.press('ArrowDown')
  await expect(cell('chữ dài')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(cell('chữ dài')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(cell('Việc')).toBeFocused()
  await photograph('long')
})

test('the menu of a cell changes rows and columns, from the mouse and the keyboard', async () => {
  await open(`${TABLE}\n`)
  await cell('Vé').click({ button: 'right' })
  await expect(page.getByRole('menuitemradio', { name: 'Căn trái' })).toBeChecked()
  await photograph('menu')
  await page.getByRole('menuitemradio', { name: 'Căn giữa' }).click()
  await expect.poll(file).toBe(`${TABLE.replace('| ---', '| :---:')}\n`)
  await expect(cell('Vé')).toBeFocused()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menuitem', { name: 'Thêm hàng phía trên' })).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(text().getByRole('row')).toHaveCount(3)
  await page.keyboard.type('Ăn')
  await expect.poll(file).toContain('| Ăn |  |\n| Vé | 100 |')
  await page.getByRole('button', { name: 'Thêm cột' }).click()
  await page.keyboard.type('Ghi')
  await expect.poll(file).toContain('| Việc | Giá | Ghi |')
  await page.getByRole('button', { name: 'Menu của bảng' }).click()
  await page.getByRole('menuitem', { name: 'Xóa bảng' }).click()
  await expect(text().getByRole('table')).toHaveCount(0)
  await expect(text()).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(text().getByRole('table')).toHaveCount(1)
})

test('a row added past the bottom of the window is brought into sight', async () => {
  await open(`${TABLE}${'\n| x | y |'.repeat(20)}\n`)
  await text().getByRole('cell').last().click()
  for (let added = 0; added < 12; added += 1) {
    await page.keyboard.press('Enter')
    await expect(text().locator('td:focus')).toBeInViewport({ ratio: 0.99 })
  }
})

test('find goes to the cell that holds the words', async () => {
  await open(`đầu\n\n${TABLE}\n`)
  await cell('Vé').click()
  await page.keyboard.press('Control+f')
  await page.keyboard.type('100')
  await page.keyboard.press('Enter')
  await expect(cell('100')).toHaveClass(/cm-table-found/)
  await page.keyboard.press('Escape')
  await expect(cell('100')).toBeFocused()
})

test('a word composed by an input method is whole, in a cell and beside the table', async () => {
  await open(`\n${TABLE}\n`)
  const typing = await page.context().newCDPSession(page)
  const compose = async (...steps: string[]) => {
    for (const text of steps)
      await typing.send('Input.imeSetComposition', {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      })
    await typing.send('Input.insertText', { text: steps.at(-1) ?? '' })
  }
  await cell('Vé').click()
  await page.keyboard.press('End')
  await compose('t', 'tie', 'tiế', 'tiếng')
  const written = TABLE.replace('Vé', 'Vétiếng')
  await expect.poll(file).toBe(`\n${written}\n`)
  await page.keyboard.press('ArrowDown')
  await compose('d', 'đ', 'đi')
  await expect.poll(file).toBe(`\n${written}\n\nđi`)
  await page.keyboard.press('Control+Home')
  await compose('d', 'đ', 'đầu')
  await expect.poll(file).toBe(`đầu\n\n${written}\n\nđi`)
})
