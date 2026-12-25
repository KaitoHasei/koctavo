import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const WIDE = Buffer.from('R0lGODlhAgABAIAAAAAAAP///yH5BAAAAAAALAAAAAACAAEAAAICBAoAOw==', 'base64')

let place: Place
let app: ElectronApplication
let page: Page

const row = (name: string) => page.getByRole('treeitem', { name, exact: true })
const text = () => page.getByRole('textbox', { name: 'Nội dung ghi chú' })

const windowNow = () =>
  app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows()
    if (!window) throw new Error('no window')
    return {
      bounds: window.getNormalBounds(),
      isMaximized: window.isMaximized(),
      isFullScreen: window.isFullScreen(),
    }
  })

const pressF11 = () =>
  app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents
    contents?.sendInputEvent({ type: 'keyDown', keyCode: 'F11' })
    contents?.sendInputEvent({ type: 'keyUp', keyCode: 'F11' })
  })

async function reopen(): Promise<void> {
  await app.close()
  app = await launch(place)
  page = await app.firstWindow()
}

test.beforeEach(async () => {
  place = await newPlace()
  await mkdir(join(place.root, 'f'))
  await mkdir(join(place.root, 'g'))
  await writeFile(join(place.root, 'a.md'), 'một ![[p.png]]')
  await writeFile(join(place.root, 'p.png'), PIXEL)
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await expect(row('a')).toBeVisible()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('the window opens again where it was, and maximized when it was', async () => {
  const bounds = { x: 90, y: 70, width: 900, height: 600 }
  await app.evaluate(({ BrowserWindow }, wanted) => {
    BrowserWindow.getAllWindows()[0]?.setBounds(wanted)
  }, bounds)
  const before = await windowNow()
  await reopen()
  await expect(row('a')).toBeVisible()
  expect(await windowNow()).toEqual(before)
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.maximize()
  })
  await expect.poll(async () => (await windowNow()).isMaximized).toBe(true)
  await reopen()
  await expect.poll(async () => (await windowNow()).isMaximized).toBe(true)
  expect((await windowNow()).bounds).toEqual(before.bounds)
})

test('F11 fills the screen, and it is still filled the next time', async () => {
  test.skip(process.platform === 'darwin')
  await pressF11()
  await expect.poll(async () => (await windowNow()).isFullScreen).toBe(true)
  await reopen()
  await expect.poll(async () => (await windowNow()).isFullScreen).toBe(true)
  await pressF11()
  await expect.poll(async () => (await windowNow()).isFullScreen).toBe(false)
})

test('a window that was maximized before it filled the screen is so again after', async () => {
  test.skip(process.platform === 'darwin')
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.maximize()
  })
  await expect.poll(async () => (await windowNow()).isMaximized).toBe(true)
  await pressF11()
  await expect.poll(async () => (await windowNow()).isFullScreen).toBe(true)
  await reopen()
  await expect.poll(async () => (await windowNow()).isFullScreen).toBe(true)
  await pressF11()
  await expect.poll(async () => (await windowNow()).isFullScreen).toBe(false)
  await expect.poll(async () => (await windowNow()).isMaximized).toBe(true)
})

test('a window kept for a screen that is gone opens on one that is there', async () => {
  await app.close()
  const state = join(place.data, 'state.json')
  const kept = JSON.parse(await readFile(state, 'utf8')) as object
  const window = { bounds: { x: 90_000, y: 90_000, width: 800, height: 600 } }
  await writeFile(state, JSON.stringify({ ...kept, window }))
  app = await launch(place)
  page = await app.firstWindow()
  await expect(row('a')).toBeVisible()
  const { bounds } = await windowNow()
  const area = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea)
  expect(bounds.x).toBeGreaterThanOrEqual(area.x)
  expect(bounds.y).toBeGreaterThanOrEqual(area.y)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(area.x + area.width)
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(area.y + area.height)
})

test('the app speaks Vietnamese at first, and English once chosen', async () => {
  await page.getByRole('button', { name: 'Cài đặt' }).click()
  await page.getByRole('button', { name: 'Ngôn ngữ: Tiếng Việt' }).click()
  await page.getByRole('menuitemradio', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Find a note' })).toBeVisible()
  await reopen()
  await expect(page.getByRole('button', { name: 'Find a note' })).toBeVisible()
})

test('a font of the machine is chosen, kept, and the window may read none itself', async () => {
  test.skip(process.platform !== 'win32')
  const familyOf = (selector: string) =>
    page.locator(selector).evaluate((element) => getComputedStyle(element).fontFamily)
  await page.getByRole('button', { name: 'Cài đặt' }).click()
  await page.getByRole('tab', { name: 'Giao diện' }).click()
  await page.getByRole('button', { name: 'Phông chữ: Phông của Koctavo' }).click()
  await page.getByRole('combobox', { name: 'Tìm phông chữ' }).fill('segoe ui')
  await page.getByRole('option', { name: 'Segoe UI', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Phông chữ: Segoe UI' })).toBeVisible()
  expect(await familyOf('body')).toMatch(/^"Segoe UI", "Lexend Variable"/)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  const read = await page.evaluate(() =>
    (window as unknown as { queryLocalFonts: () => Promise<unknown[]> }).queryLocalFonts().then(
      (fonts) => fonts.length,
      () => 0,
    ),
  )
  expect(read).toBe(0)
  await reopen()
  await expect(row('a')).toBeVisible()
  expect(await familyOf('body')).toMatch(/^"Segoe UI"/)
  expect(
    await page
      .locator('aside span')
      .first()
      .evaluate((one) => getComputedStyle(one).fontFamily),
  ).toMatch(/^"?Lexend/)
})

test('a note is dragged into a folder with a real mouse, and its picture follows', async () => {
  await row('a').click()
  await expect(text()).toBeFocused()
  await page.keyboard.type('thêm ')
  await row('a').dragTo(row('f'))
  await expect.poll(() => readdir(join(place.root, 'f'))).toEqual(['a.md'])
  await expect(row('a')).toHaveAttribute('aria-level', '2')
  await expect(text()).toBeVisible()
  await row('p.png').dragTo(row('f'))
  await expect(page.getByRole('status')).toContainText('Đã chuyển “p.png” tới “f”.')
  await expect
    .poll(async () => (await readdir(join(place.root, 'f'))).sort())
    .toEqual(['a.md', 'p.png'])
  expect(await readFile(join(place.root, 'f', 'a.md'), 'utf8')).toBe('thêm một ![[p.png]]')
  await row('f').dragTo(row('g'))
  await page.waitForTimeout(300)
  expect((await readdir(place.root)).sort()).toEqual(['f', 'g'])
})

test('a picture is added with the file chooser', async () => {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Thêm ảnh' }).click(),
  ])
  await chooser.setFiles({ name: 'Biển [1].png', mimeType: 'image/png', buffer: PIXEL })
  await expect(row('Biển 1.png')).toBeVisible()
  expect(await readFile(join(place.root, 'Biển 1.png'))).toEqual(PIXEL)
})

test('vaults are switched between, each with its own pictures of the same name', async () => {
  const other = join(place.root, '..', 'other')
  await mkdir(other)
  await writeFile(join(other, 'p.png'), WIDE)
  const width = () =>
    page
      .getByRole('img', { name: 'p.png' })
      .evaluate((one: HTMLImageElement) => one.naturalWidth)
      .catch(() => 0)
  await row('p.png').click()
  await expect.poll(width).toBe(1)
  await choosing(app, other)
  await page.getByRole('button', { name: 'Đổi kho' }).click()
  await page.getByRole('menuitem', { name: 'Thêm kho từ thư mục' }).click()
  await expect(row('a')).toBeHidden()
  await row('p.png').click()
  await expect.poll(width).toBe(2)
  await page.getByRole('button', { name: 'Đổi kho' }).click()
  await page.getByRole('menuitemradio', { name: 'vault' }).click()
  await expect(row('a')).toBeVisible()
  await row('p.png').click()
  await expect.poll(width).toBe(1)
  await reopen()
  await expect(row('a')).toBeVisible()
})

test('a vault is created where the person says, then leaves the app and stays on the disk', async () => {
  const shelf = join(place.root, '..')
  await choosing(app, shelf)
  await page.getByRole('button', { name: 'Đổi kho' }).click()
  await page.getByRole('menuitem', { name: 'Tạo kho mới' }).click()
  await page.getByRole('textbox', { name: 'Tên kho' }).fill('vault')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('cùng tên')
  await page.getByRole('textbox', { name: 'Tên kho' }).fill('Sách')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Chưa có ghi chú.')).toBeVisible()
  await page.keyboard.press('Control+n')
  await expect(page.getByRole('textbox', { name: 'Tên ghi chú' })).toBeFocused()
  await page.keyboard.type('Một')
  await page.keyboard.press('Enter')
  await expect.poll(() => readdir(join(shelf, 'Sách'))).toEqual(['Một.md'])
  await page.getByRole('button', { name: 'Cài đặt' }).click()
  await page.getByRole('tab', { name: 'Kho' }).click()
  await page.getByRole('button', { name: 'Gỡ “Sách” khỏi ứng dụng' }).click()
  await expect(page.getByRole('button', { name: 'Chọn thư mục' }).first()).toBeAttached()
  await expect(page.getByRole('status')).toContainText('Đã gỡ “Sách”')
  expect(await readdir(join(shelf, 'Sách'))).toEqual(['Một.md'])
  await reopen()
  await expect(page.getByRole('button', { name: /^vault/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Sách/ })).toHaveCount(0)
})

test('a toast can be closed with the mouse over the settings, which stay open', async () => {
  const other = join(place.root, '..', 'other')
  await mkdir(other)
  await choosing(app, other)
  await page.getByRole('button', { name: 'Cài đặt' }).click()
  await page.getByRole('tab', { name: 'Kho' }).click()
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await expect(row('a')).toBeHidden()
  await page.getByRole('button', { name: 'Cài đặt' }).click()
  await page.getByRole('tab', { name: 'Kho' }).click()
  await page.getByRole('button', { name: 'Gỡ “vault” khỏi ứng dụng' }).click()
  const toast = page.getByRole('status')
  await expect(toast).toContainText('Đã gỡ “vault”')
  await toast.getByRole('button', { name: 'Đóng' }).click()
  await expect(toast).toHaveText('')
  await expect(page.getByRole('dialog', { name: 'Cài đặt' })).toBeVisible()
})
