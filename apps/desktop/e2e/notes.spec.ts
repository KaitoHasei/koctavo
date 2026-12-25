import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

let place: Place
let app: ElectronApplication
let page: Page

const file = (name: string) => readFile(join(place.root, name), 'utf8')
const text = () => page.getByRole('textbox', { name: 'Nội dung ghi chú' })
const title = () => page.getByRole('textbox', { name: 'Tên ghi chú' })
const row = (name: string) => page.getByRole('treeitem', { name, exact: true })

async function openNote(name: string): Promise<void> {
  await row(name).click()
  await expect(title()).toHaveValue(name)
  await expect(text()).toBeFocused()
}

test.beforeEach(async () => {
  place = await newPlace()
  await writeFile(join(place.root, 'Kế hoạch.md'), '\uFEFF# Quý 1\r\n\r\nxem [[Ngân sách]]\r\n')
  await writeFile(join(place.root, 'Ngân sách.md'), 'chi phí Đà Lạt\n')
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await expect(row('Kế hoạch')).toBeVisible()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('a note is written, named, and is a plain file; closing at once loses nothing', async () => {
  await page.keyboard.press('Control+n')
  await expect(title()).toBeFocused()
  await page.keyboard.type('Ghi mới')
  await page.keyboard.press('Enter')
  await expect(text()).toBeFocused()
  await expect(row('Ghi mới')).toBeVisible()
  await page.keyboard.type('chữ cuối')
  const closed = app.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.close()
  })
  await closed
  expect(await file('Ghi mới.md')).toBe('chữ cuối')
})

test('markdown is formatted in place, and its marks come back under the cursor', async () => {
  await openNote('Kế hoạch')
  await page.keyboard.press('Control+End')
  await expect(text().locator('.cm-heading-1')).toHaveText('Quý 1')
  await expect(text().getByText('Ngân sách')).toHaveClass(/cm-link/)
  await expect(text()).not.toContainText('[[')
  await page.keyboard.press('Control+Home')
  await expect(text().locator('.cm-heading-1')).toHaveText('# Quý 1')
  expect(await file('Kế hoạch.md')).toBe('\uFEFF# Quý 1\r\n\r\nxem [[Ngân sách]]\r\n')
})

test('a slash inserts a block, and a task is ticked by a click', async () => {
  await openNote('Ngân sách')
  await page.keyboard.press('Control+End')
  await page.keyboard.type('/')
  await expect(page.getByRole('option')).toHaveCount(8)
  await expect(page.locator('[role=option] svg')).toHaveCount(8)
  await page.keyboard.type('viec')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.getByRole('option', { name: 'Danh sách việc' }).click()
  await page.keyboard.type('mua vé')
  await page.keyboard.press('Control+Home')
  await text().getByRole('checkbox').click()
  await expect.poll(() => file('Ngân sách.md')).toBe('chi phí Đà Lạt\n- [x] mua vé')
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/bang')
  await page.getByRole('option', { name: 'Bảng' }).click()
  await expect.poll(() => file('Ngân sách.md')).toContain('| Cột 1 | Cột 2 |\n| --- | --- |')
  await expect(text().getByRole('columnheader')).toHaveText(['Cột 1', 'Cột 2'])
})

test('two brackets offer the notes, a link opens or creates its note', async () => {
  await openNote('Ngân sách')
  await page.keyboard.press('Control+End')
  await page.keyboard.type('[[ke ho')
  await page.getByRole('option', { name: 'Kế hoạch' }).click()
  await page.keyboard.type(' và [[Chưa có]] ')
  await expect.poll(() => file('Ngân sách.md')).toContain('[[Kế hoạch]] và [[Chưa có]]')
  await expect(page.getByRole('region', { name: /1 ghi chú nhắc tới/ })).toContainText('Kế hoạch')
  await text().getByText('Chưa có').click()
  await expect(title()).toHaveValue('Chưa có')
  expect(await readdir(place.root)).toContain('Chưa có.md')
})

test('renaming a note rewrites the links to it and nothing else', async () => {
  await openNote('Ngân sách')
  await title().fill('Chi phí')
  await page.keyboard.press('Enter')
  await expect(row('Chi phí')).toBeVisible()
  expect(await file('Kế hoạch.md')).toBe('\uFEFF# Quý 1\r\n\r\nxem [[Chi phí]]\r\n')
})

test('Ctrl+P finds a note by its content without accents', async () => {
  await page.keyboard.press('Control+p')
  await page.keyboard.type('da lat')
  await expect(page.getByRole('option', { name: /Ngân sách/ })).toContainText('chi phí Đà Lạt')
  await page.keyboard.press('Enter')
  await expect(title()).toHaveValue('Ngân sách')
})

test('a pasted picture is stored beside the note and shown in it', async () => {
  await openNote('Ngân sách')
  await page.keyboard.press('Control+End')
  await text().evaluate((element, encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([bytes], 'x.png', { type: 'image/png' }))
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }))
  }, PIXEL)
  await expect.poll(() => file('Ngân sách.md')).toBe('chi phí Đà Lạt\n![[Ngân sách.png]]')
  expect(await readdir(place.root)).toContain('Ngân sách.png')
  await page.keyboard.press('Control+Home')
  const image = text().getByRole('img', { name: 'Ngân sách.png' })
  await expect.poll(() => image.evaluate((one: HTMLImageElement) => one.naturalWidth)).toBe(1)
})

test('another program changes the open note while it is typed in: both are kept', async () => {
  await openNote('Ngân sách')
  await page.keyboard.press('Control+End')
  await page.keyboard.type('của tôi')
  await writeFile(join(place.root, 'Ngân sách.md'), 'của họ')
  await page.keyboard.type(' thêm')
  await page.getByRole('button', { name: 'Xem hai bản' }).click()
  await page.getByRole('button', { name: 'Giữ cả hai' }).click()
  await expect(row('Ngân sách (bản của tôi)')).toBeVisible()
  expect(await file('Ngân sách.md')).toBe('của họ')
  expect(await file('Ngân sách (bản của tôi).md')).toBe('chi phí Đà Lạt\ncủa tôi thêm')
  await expect(text()).toHaveText('của họ')
})

test('nothing in a note runs, and a web link opens nothing in the window', async () => {
  const hostile = '<img src=x onerror="document.title=1"><script>document.title=2</script>'
  await writeFile(
    join(place.root, 'Lạ.md'),
    `${hostile}\n\n[bấm](javascript:document.title=3)\n\n[hai](https://b.vn\n"dòng")\n\ncuối`,
  )
  await openNote('Lạ')
  await page.keyboard.press('Control+End')
  await expect(text()).toContainText('<script>')
  await text().getByText('bấm').click()
  await page.waitForTimeout(200)
  expect(await page.title()).toBe('Koctavo')
  expect(app.windows()).toHaveLength(1)
})

test('a note is read and written as raw markdown, tab by tab', async () => {
  const written = '# Quý 1\n\n**chi** phí\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n'
  await writeFile(join(place.root, 'Bảng.md'), written)
  const pick = async (name: string) => {
    await page.getByRole('button', { name: 'Menu ghi chú' }).click()
    await page.getByRole('menuitem', { name }).click()
  }
  await openNote('Bảng')
  await expect(text().getByRole('table')).toBeVisible()
  await pick('Xem Markdown gốc')
  await expect(text()).toBeFocused()
  await expect(text().getByRole('table')).toHaveCount(0)
  await expect(text().locator('.cm-line')).toHaveText(written.split('\n'))
  const pictures = process.env.KOCTAVO_PICTURES
  if (pictures) await page.screenshot({ path: join(pictures, 'source.png') })
  expect(await file('Bảng.md')).toBe(written)
  await page.keyboard.press('Control+End')
  await page.keyboard.type('| 3 | 4 |')
  await expect.poll(() => file('Bảng.md')).toBe(`${written}| 3 | 4 |`)
  await openNote('Ngân sách')
  await page.keyboard.press('Control+End')
  await page.getByRole('button', { name: 'Menu ghi chú' }).click()
  await expect(page.getByRole('menuitem', { name: 'Xem Markdown gốc' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Bảng' }).click()
  await expect(text().locator('.cm-line').first()).toHaveText('# Quý 1')
  await pick('Xem dạng trình bày')
  await expect(text().getByRole('cell')).toHaveText(['1', '2', '3', '4'])
  await page.keyboard.press('Control+z')
  await expect.poll(() => file('Bảng.md')).toBe(written)
})

test('a slash under a picture that follows a list stays at the margin', async () => {
  await writeFile(join(place.root, 'x.png'), Buffer.from(PIXEL, 'base64'))
  await writeFile(join(place.root, 'Danh sách.md'), '- mục\n![[x.png]]')
  await openNote('Danh sách')
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  const line = text().locator('.cm-line').last()
  const padding = () => line.evaluate((element) => getComputedStyle(element).paddingLeft)
  expect(await padding()).toBe('0px')
  await page.keyboard.type('/')
  await expect(page.getByRole('option').first()).toBeVisible()
  expect(await padding()).toBe('0px')
})
