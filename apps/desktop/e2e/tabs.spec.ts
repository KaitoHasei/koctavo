import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

let place: Place
let app: ElectronApplication
let page: Page

const row = (name: string) => page.getByRole('treeitem', { name, exact: true })
const tab = (name: string) => page.getByRole('tab', { name, exact: true })
const title = () => page.getByRole('textbox', { name: 'Tên ghi chú' })
const text = () => page.getByRole('textbox', { name: 'Nội dung ghi chú' })

test.beforeEach(async () => {
  place = await newPlace()
  await mkdir(join(place.root, 'f'))
  await writeFile(
    join(place.root, 'dài.md'),
    Array.from({ length: 400 }, (_, at) => `dòng ${at}`).join('\n\n'),
  )
  await writeFile(join(place.root, 'f', 'b.md'), '[[dài]]')
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await row('dài').click()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('a note comes back where it was read, with its undo', async () => {
  await expect(text()).toBeFocused()
  await page.keyboard.type('đầu ')
  await text().hover()
  await page.mouse.wheel(0, 6000)
  const middle = () =>
    page.evaluate(() => {
      const lines = [...document.querySelectorAll('.cm-line')]
      return lines.find((line) => line.getBoundingClientRect().top > 300)?.textContent
    })
  await expect.poll(middle).toMatch(/dòng [1-9]\d/)
  await page.waitForTimeout(300)
  const read = await middle()
  await row('f').click()
  await row('b').click()
  await expect(title()).toHaveValue('b')
  await tab('dài').click()
  await expect(title()).toHaveValue('dài')
  await expect.poll(middle).toBe(read)
  await page.keyboard.press('Control+z')
  await expect
    .poll(async () => (await readFile(join(place.root, 'dài.md'), 'utf8')).slice(0, 6))
    .toBe('dòng 0')
})

test('tabs close with the keyboard while the window stays, and the plus writes beside', async () => {
  await row('f').click()
  await row('b').click()
  await page.getByRole('button', { name: 'Tạo ghi chú cạnh tệp đang mở' }).click()
  await expect(title()).toHaveValue('Chưa đặt tên')
  await page.keyboard.type('Mới')
  await page.keyboard.press('Control+w')
  await expect(page.getByRole('tab')).toHaveText(['dài', 'b'])
  expect(await readFile(join(place.root, 'f', 'Mới.md'), 'utf8')).toBe('')
  await page.keyboard.press('Control+w')
  await page.keyboard.press('Control+w')
  await expect(page.getByRole('tab')).toHaveCount(0)
  await page.keyboard.press('Control+w')
  await page.waitForTimeout(200)
  expect(app.windows()).toHaveLength(1)
})

test('the graph keeps its view while another tab is shown', async () => {
  const picture = () =>
    page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await page.getByRole('button', { name: 'Sơ đồ liên kết' }).click()
  await page.getByRole('button', { name: 'Phóng to' }).click()
  await page.getByRole('button', { name: 'Phóng to' }).click()
  await page.mouse.move(5, 5)
  await page.waitForTimeout(500)
  const before = await picture()
  await tab('dài').click()
  await expect(page.locator('canvas')).toBeHidden()
  await tab('Sơ đồ liên kết').click()
  await page.mouse.move(5, 5)
  await expect.poll(picture).toBe(before)
})

test('a graph still being laid out rests while another tab is shown, then goes on', async () => {
  await Promise.all(
    Array.from({ length: 2500 }, (_, at) =>
      writeFile(join(place.root, 'f', `n${at}.md`), `[[n${Math.floor(at / 3)}]]`),
    ),
  )
  await page.evaluate(() => {
    const clearRect: (...given: number[]) => void = Reflect.get(
      CanvasRenderingContext2D.prototype,
      'clearRect',
    )
    Object.assign(window, { drawn: 0 })
    CanvasRenderingContext2D.prototype.clearRect = function (...given) {
      ;(window as unknown as { drawn: number }).drawn += 1
      clearRect.apply(this, given)
    }
  })
  const drawnIn = async (time: number) => {
    const drawn = () => page.evaluate(() => (window as unknown as { drawn: number }).drawn)
    const before = await drawn()
    await page.waitForTimeout(time)
    return (await drawn()) - before
  }
  await page.getByRole('button', { name: 'Sơ đồ liên kết' }).click()
  await expect(page.getByRole('img', { name: /250\d ghi chú/ })).toBeVisible()
  expect(await drawnIn(200)).toBeGreaterThan(2)
  await tab('dài').click()
  await expect(title()).toHaveValue('dài')
  await page.waitForTimeout(100)
  expect(await drawnIn(300)).toBe(0)
  await tab('Sơ đồ liên kết').click()
  await expect(page.locator('canvas')).toBeVisible()
  expect(await drawnIn(200)).toBeGreaterThan(2)
})

test('the cross stands as far from the edge in every tab', async () => {
  await row('f').click()
  await row('b').click()
  await expect(tab('b')).toBeVisible()
  const gaps = await page.getByRole('tablist').evaluate((list) =>
    [...list.children].map((one) => {
      const cross = one.lastElementChild?.getBoundingClientRect()
      return one.getBoundingClientRect().right - (cross?.right ?? 0)
    }),
  )
  expect(gaps).toHaveLength(2)
  expect(gaps[0]).toBeGreaterThan(4)
  expect(gaps[1]).toBeCloseTo(gaps[0] ?? 0, 1)
  const cross = page.getByRole('button', { name: 'Đóng tab “dài”' })
  await expect(cross).toHaveCSS('opacity', '0')
  await tab('dài').hover()
  await expect(cross).toHaveCSS('opacity', '1')
})
