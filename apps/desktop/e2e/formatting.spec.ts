import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

let place: Place
let app: ElectronApplication
let page: Page

const bar = () => page.getByRole('toolbar', { name: 'Định dạng chữ đang chọn' })
const press = (name: string) => bar().getByRole('button', { name, exact: true }).click()
const stored = () => readFile(join(place.root, 'a.md'), 'utf8')

test.beforeEach(async () => {
  place = await newPlace()
  await writeFile(join(place.root, 'a.md'), 'một hai ba')
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await page.getByRole('treeitem', { name: 'a', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Nội dung ghi chú' })).toBeFocused()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('words chosen with the mouse are formatted from the bar above them', async () => {
  const line = page.locator('.cm-line').first()
  const box = await line.boundingBox()
  if (!box) throw new Error('no line')
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, box.y + box.height / 2, { steps: 5 })
  await expect(bar()).toBeHidden()
  await page.mouse.up()
  await expect(bar()).toBeVisible()
  const shown = await bar().boundingBox()
  expect((shown?.y ?? 0) + (shown?.height ?? 0)).toBeLessThanOrEqual(box.y + 2)
  await press('In đậm')
  await press('Gạch chân')
  await expect.poll(stored).toBe('**<u>một hai ba</u>**')
  await expect(bar().getByRole('button', { name: 'In đậm' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await press('In đậm')
  await expect.poll(stored).toBe('<u>một hai ba</u>')
  await page.keyboard.press('End')
  await expect(bar()).toBeHidden()
  await page.getByRole('textbox', { name: 'Tên ghi chú' }).click()
  await expect(line).toHaveText('một hai ba')
  await expect(line.locator('.cm-underlined').first()).toHaveCSS(
    'text-decoration-line',
    'underline',
  )
})

test('lines become headings and lists from the bar and the keyboard', async () => {
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('bốn')
  await page.keyboard.press('Control+a')
  await press('Danh sách đánh số')
  await expect.poll(stored).toBe('1. một hai ba\n2. bốn')
  await expect(bar().getByRole('button', { name: 'Danh sách đánh số' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await press('Danh sách việc')
  await expect.poll(stored).toBe('- [ ] một hai ba\n- [ ] bốn')
  await page.keyboard.press('Control+Shift+Digit8')
  await expect.poll(stored).toBe('- một hai ba\n- bốn')
  await page.keyboard.press('Control+2')
  await expect.poll(stored).toBe('## một hai ba\n## bốn')
  await press('Tiêu đề 2')
  await expect.poll(stored).toBe('một hai ba\nbốn')
})

test('the keyboard formats too, and a link is typed in the bar', async () => {
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Control+Shift+ArrowLeft')
  await expect(bar()).toBeVisible()
  await page.keyboard.press('Control+i')
  await expect.poll(stored).toBe('một hai *ba*')
  await page.keyboard.press('Control+i')
  await page.keyboard.press('Control+k')
  await expect(bar().getByRole('textbox', { name: 'Địa chỉ web' })).toBeFocused()
  await page.keyboard.type('koctavo.vn/trang')
  await page.keyboard.press('Enter')
  await expect.poll(stored).toBe('một hai [ba](https://koctavo.vn/trang)')
  await page.keyboard.type('!')
  await expect.poll(stored).toContain('!')
})
