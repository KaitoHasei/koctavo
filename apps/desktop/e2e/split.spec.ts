import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

let place: Place
let app: ElectronApplication
let page: Page

const row = (name: string) => page.getByRole('treeitem', { name, exact: true })
const pane = (at: number) => page.locator('main > section').nth(at)
const text = (at: number) => pane(at).getByRole('textbox', { name: 'Nội dung ghi chú' })
const stored = (name: string) => readFile(join(place.root, name), 'utf8')

test.beforeEach(async () => {
  place = await newPlace()
  await writeFile(join(place.root, 'a.md'), 'một')
  await writeFile(join(place.root, 'b.md'), 'xem [[a]]')
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await row('a').click()
  await page.getByRole('button', { name: 'Chia đôi' }).click()
  await row('b').click()
  await expect(text(1)).toBeFocused()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('two notes stand side by side in equal halves, both written, closing at once', async () => {
  const [left, right] = [await pane(0).boundingBox(), await pane(1).boundingBox()]
  expect(Math.abs((left?.width ?? 0) - (right?.width ?? 9))).toBeLessThan(2)
  await expect(page.getByRole('button', { name: 'Chia đôi' })).toHaveCount(0)
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' phải')
  await text(0).click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' trái')
  await app.close()
  expect(await stored('a.md')).toBe('một trái')
  expect(await stored('b.md')).toBe('xem [[a]] phải')
})

test('a rename in one half rewrites the link shown in the other', async () => {
  await pane(0).getByRole('textbox', { name: 'Tên ghi chú' }).fill('z')
  await page.keyboard.press('Enter')
  await expect(text(0)).toBeFocused()
  await expect.poll(() => readdir(place.root)).toEqual(['b.md', 'z.md'])
  await expect.poll(() => stored('b.md')).toBe('xem [[z]]')
  await expect(text(1)).toContainText('xem z')
})

test('the halves are gone between, joined and split again by keyboard, undo kept', async () => {
  await page.keyboard.press('Control+End')
  await page.keyboard.type('!')
  await page.keyboard.press('Control+\\')
  await expect(text(0)).toBeFocused()
  await page.keyboard.press('Control+\\')
  await expect(text(1)).toBeFocused()
  await pane(0).getByRole('button', { name: 'Đóng khung này' }).click()
  await expect(page.getByRole('tab')).toHaveText(['b', 'a'])
  await expect(text(0)).toBeFocused()
  await row('b').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Mở ở khung bên cạnh' }).click()
  await expect(text(1)).toBeFocused()
  await expect(text(0)).toContainText('một')
  await page.keyboard.press('Control+z')
  await expect.poll(() => stored('b.md')).toBe('xem [[a]]')
  await page.keyboard.press('Control+w')
  await expect(page.locator('main > section')).toHaveCount(1)
  await expect(page.getByRole('tab')).toHaveText(['a'])
})

test('the graph stands beside a note, and both stay whole in the smallest window', async () => {
  await page.getByRole('button', { name: 'Sơ đồ liên kết' }).click()
  await expect(pane(1).getByRole('img', { name: /2 ghi chú, 1 liên kết/ })).toBeVisible()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setSize(640, 400)
  })
  await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThan(700)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBe(0)
  for (const at of [0, 1])
    await expect(pane(at).getByRole('button', { name: 'Đóng khung này' })).toBeInViewport()
})
