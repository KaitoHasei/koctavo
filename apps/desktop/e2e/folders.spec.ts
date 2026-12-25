import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const CODE = 'x\n\n```js\nconst a = "b"\n```\n\n- một\n  - hai\n'

let place: Place
let app: ElectronApplication
let page: Page

const row = (name: string) => page.getByRole('treeitem', { name, exact: true })
const text = () => page.getByRole('textbox', { name: 'Nội dung ghi chú' })

test.beforeEach(async () => {
  place = await newPlace()
  await mkdir(join(place.root, 'Cũ'))
  await writeFile(join(place.root, 'Cũ', 'a.md'), 'chữ')
  await writeFile(join(place.root, 'Cũ', 'p.png'), PIXEL)
  await writeFile(join(place.root, 'b.md'), '[[Cũ/a]] ![[Cũ/p.png]]')
  await writeFile(join(place.root, 'code.md'), CODE)
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await expect(row('b')).toBeVisible()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('a folder is renamed while its note is open and typed in, and the links follow', async () => {
  await row('Cũ').click()
  await row('a').click()
  await expect(text()).toBeFocused()
  await page.keyboard.type('thêm ')
  await row('Cũ').focus()
  await page.keyboard.press('F2')
  await page.getByRole('textbox', { name: 'Tên thư mục' }).fill('Mới')
  await page.keyboard.press('Enter')
  await expect(row('Mới')).toBeVisible()
  await expect(text()).toHaveText('thêm chữ')
  expect(await readFile(join(place.root, 'Mới', 'a.md'), 'utf8')).toBe('thêm chữ')
  expect(await readFile(join(place.root, 'b.md'), 'utf8')).toBe('[[a]] ![[Mới/p.png]]')
  expect((await readdir(place.root)).sort()).toEqual(['Mới', 'b.md', 'code.md'])
})

test('a picture of the vault opens in the window', async () => {
  await row('Cũ').click()
  await row('p.png').click()
  const picture = page.getByRole('img', { name: 'p.png' })
  await expect.poll(() => picture.evaluate((one: HTMLImageElement) => one.naturalWidth)).toBe(1)
})

test('the theme chosen is still there the next time', async () => {
  const theme = () => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)
  await page.getByRole('button', { name: 'Giao diện' }).click()
  await page.getByRole('menuitemradio', { name: 'Tối' }).click()
  await expect.poll(theme).toBe('dark')
  await app.close()
  app = await launch(place)
  page = await app.firstWindow()
  await expect(row('b')).toBeVisible()
  expect(await theme()).toBe('dark')
})

test('code is colored and copied, and a list stands inside the text', async () => {
  await app.evaluate(({ clipboard }) => {
    const copied: string[] = []
    Object.assign(globalThis, { copied })
    Object.assign(clipboard, { writeText: (words: string) => copied.push(words) })
  })
  await row('code').click()
  const line = text().locator('.cm-code-line').nth(1)
  await expect(line).toHaveText('const a = "b"')
  const colorOf = (words: string) =>
    line.getByText(words, { exact: true }).evaluate((one) => getComputedStyle(one).color)
  await expect.poll(() => colorOf('const')).not.toBe(await colorOf('"b"'))
  await text().getByRole('button', { name: 'Sao chép' }).click()
  const copied = () => app.evaluate(() => (globalThis as unknown as { copied: string[] }).copied)
  await expect.poll(copied).toEqual(['const a = "b"'])
  const leftOf = (words: string) =>
    text().evaluate((root, wanted) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.textContent?.indexOf(wanted) ?? -1
        if (at === -1) continue
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + 1)
        return range.getBoundingClientRect().left
      }
      return 0
    }, words)
  const [plain, one, two] = [await leftOf('x'), await leftOf('một'), await leftOf('hai')]
  expect(one).toBeGreaterThan(plain + 24)
  expect(two).toBeGreaterThan(one + 16)
})

test('Enter after a fence keeps the language as it was typed', async () => {
  await writeFile(join(place.root, 'fences.md'), '')
  await row('fences').click()
  await expect(text()).toBeFocused()
  for (const language of ['', 'java', 'text']) {
    await page.keyboard.type(`\`\`\`${language}`)
    await expect(page.getByRole('option').first()).toBeVisible()
    await page.waitForTimeout(150)
    await page.keyboard.press('Enter')
    await page.keyboard.type('x')
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
  }
  await expect
    .poll(() => readFile(join(place.root, 'fences.md'), 'utf8'))
    .toBe('```\nx\n```\n```java\nx\n```\n```text\nx\n```\n')
})

test('a long item wraps under its own words, at every level and in a quote', async () => {
  const long = 'chữ dài '.repeat(40).trim()
  const items = ['- ', '  - ', '\t\t- ', '> - ', '>   - ', '1. ', '- [ ] ']
  const doc = `đầu\n\n- a\n\t- b\n\t\t- ${long}\n\n${items
    .filter((_, at) => at !== 2)
    .map((item) => `${item}${long}`)
    .join('\n')}\n`
  await writeFile(join(place.root, 'long.md'), doc)
  await row('long').click()
  await expect(text()).toBeFocused()
  const lines = await text().evaluate((root) =>
    [...root.querySelectorAll('.cm-line')]
      .filter((line) => line.textContent.includes('chữ dài'))
      .map((line) => {
        const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
        const lefts: number[] = []
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.includes('chữ dài')) continue
          const range = document.createRange()
          range.setStart(node, node.textContent.indexOf('chữ dài'))
          range.setEnd(node, node.textContent.length)
          lefts.push(...[...range.getClientRects()].map(({ left }) => left))
        }
        return { edge: line.getBoundingClientRect().left, lefts }
      }),
  )
  expect(lines).toHaveLength(7)
  for (const { edge, lefts } of lines) {
    expect(lefts.length).toBeGreaterThan(1)
    expect(lefts[0]).toBeGreaterThan(edge + 20)
    for (const left of lefts) expect(Math.abs(left - (lefts[0] ?? 0))).toBeLessThan(5)
  }
})
