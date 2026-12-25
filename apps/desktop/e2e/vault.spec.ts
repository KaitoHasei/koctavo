import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

let place: Place
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  place = await newPlace()
  await writeFile(join(place.root, 'a.md'), 'old')
  app = await launch(place)
  page = await app.firstWindow()
  await expect(page.getByRole('button', { name: 'Chọn thư mục' })).toBeVisible()
  await choosing(app, place.root)
  await page.evaluate(() => window.bridge.chooseVault())
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('what is typed last is on the disk when the window has closed', async () => {
  await page.evaluate(async () => {
    const note = await window.bridge.read('a.md')
    if (!note.ok) throw new Error(note.problem)
    window.bridge.beforeClose(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
      return (await window.bridge.write('a.md', 'typed last', note.value.version)).ok
    })
  })
  await page.waitForTimeout(100)
  const closed = app.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.close()
  })
  await closed
  expect(await readFile(join(place.root, 'a.md'), 'utf8')).toBe('typed last')
})

test('the window stays when its words could not be saved', async () => {
  await page.evaluate(() => {
    window.bridge.beforeClose(() => Promise.resolve(false))
  })
  await page.waitForTimeout(100)
  await app.evaluate(({ app: running }) => {
    running.quit()
  })
  await page.waitForTimeout(500)
  expect(app.windows()).toHaveLength(1)
  await page.evaluate(() => {
    window.bridge.beforeClose(() => Promise.resolve(true))
  })
})

test('no shortcut reloads the page, and a page that was reloaded can still be closed', async () => {
  await page.evaluate(() => {
    window.bridge.beforeClose(() => Promise.resolve(false))
    document.title = 'typed'
  })
  await page.waitForTimeout(100)
  const roles = await app.evaluate(({ Menu }) =>
    (Menu.getApplicationMenu()?.items ?? []).flatMap((item) =>
      (item.submenu?.items ?? []).map(({ role }) => role?.toLowerCase()),
    ),
  )
  expect(roles).not.toContain('reload')
  expect(roles).not.toContain('forcereload')
  const closed = app.waitForEvent('close')
  await app.evaluate(async ({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows()
    if (!window) throw new Error('no window')
    const loaded = new Promise<void>((resolve) => {
      window.webContents.once('did-finish-load', () => {
        resolve()
      })
    })
    window.webContents.reload()
    await loaded
    setTimeout(() => {
      window.close()
    }, 50)
  })
  await closed
})

test('a picture of the vault is shown, and nothing else of it', async () => {
  await writeFile(join(place.root, 'fake.png'), '<script>alert(1)</script>')
  const shown = await page.evaluate(
    async (bytes) => {
      const saved = await window.bridge.savePicture('a.md', new Uint8Array(bytes))
      if (!saved.ok) throw new Error(saved.problem)
      await window.bridge.chooseVault()
      const widthOf = (url: string) =>
        new Promise<number>((resolve) => {
          const image = new Image()
          image.onload = () => {
            resolve(image.naturalWidth)
          }
          image.onerror = () => {
            resolve(0)
          }
          image.src = url
        })
      const url = await window.bridge.pictureUrl(saved.value.name, 'a.md')
      return Promise.all(
        [url ?? '', 'app://vault/a.md', 'app://vault/fake.png', 'app://vault/..%2fx.png'].map(
          widthOf,
        ),
      )
    },
    [...PIXEL],
  )
  expect(shown).toEqual([1, 0, 0, 0])
})

test('the vault of last time opens again', async () => {
  await app.close()
  app = await launch(place)
  page = await app.firstWindow()
  expect(await page.evaluate(() => window.bridge.openLastVault())).toMatchObject({
    notes: ['a.md'],
  })
})
