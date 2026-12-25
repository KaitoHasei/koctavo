import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { launch, newPlace, type Place } from './launch.ts'

let place: Place
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  place = await newPlace()
  app = await launch(place)
  page = await app.firstWindow()
  await expect(page.getByRole('heading')).toBeVisible()
})

test.afterEach(async () => {
  await app.close()
  await place.remove()
})

test('the window runs sandboxed and sees nothing but the bridge', async () => {
  const preferences = await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents as unknown as {
      getLastWebPreferences: () => Record<string, unknown>
    }
    const { sandbox, contextIsolation, nodeIntegration } = contents.getLastWebPreferences()
    return { sandbox, contextIsolation, nodeIntegration }
  })
  expect(preferences).toEqual({ sandbox: true, contextIsolation: true, nodeIntegration: false })
  expect(await page.evaluate(() => Object.keys(window.bridge).sort())).toEqual([
    'addPicture',
    'beforeClose',
    'chooseVault',
    'copy',
    'create',
    'createFolder',
    'createVault',
    'discard',
    'discardFolder',
    'follow',
    'font',
    'fonts',
    'forgetVault',
    'graph',
    'language',
    'linksTo',
    'list',
    'move',
    'onChange',
    'openLastVault',
    'openVault',
    'pictureUrl',
    'platform',
    'read',
    'rename',
    'renameFolder',
    'savePicture',
    'search',
    'setFont',
    'setLanguage',
    'setTheme',
    'theme',
    'vaults',
    'write',
  ])
  expect(await page.evaluate(() => 'require' in globalThis || 'process' in globalThis)).toBe(false)
})

test('the window of a test is not seen and does not take the keyboard', async () => {
  const seen = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((window) => ({
        isShown: window.isVisible(),
        opacity: window.getOpacity(),
        hasKeyboard: window.isFocused(),
      })),
    )
  await expect.poll(seen).toEqual([{ isShown: true, opacity: 0, hasKeyboard: false }])
})

test('the window reaches no network, by its own policy', async () => {
  const refused = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener('securitypolicyviolation', (event) => {
          resolve(event.effectiveDirective)
        })
        fetch('https://nowhere.invalid').catch(() => {
          setTimeout(() => {
            resolve('not by the policy')
          }, 200)
        })
      }),
  )
  expect(refused).toBe('connect-src')
})

test('the main process judges a web link again', async () => {
  await app.evaluate(({ shell }) => {
    const asked: string[] = []
    Object.assign(globalThis, { asked })
    shell.openExternal = (url) => {
      asked.push(url)
      return Promise.resolve()
    }
  })
  await page.evaluate(() => {
    window.open('file:///C:/Windows/notepad.exe')
    window.open('ms-settings:')
    window.open('https://a.invalid/x')
  })
  const asked = () => app.evaluate(() => (globalThis as unknown as { asked: string[] }).asked)
  await expect.poll(asked).toEqual(['https://a.invalid/x'])
})

test('the window goes nowhere and opens no other', async () => {
  expect(await page.evaluate(() => window.open('about:blank') === null)).toBe(true)
  await page.evaluate(() => {
    location.href = 'https://nowhere.invalid/'
  })
  await page.waitForTimeout(300)
  expect(page.url()).toBe('app://window/index.html')
  expect(app.windows()).toHaveLength(1)
})

test('no menu bar stands above the window while it is developed', async () => {
  test.skip(process.platform === 'darwin')
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.end('<title>dev</title>')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const own = await newPlace()
  const developed = await launch(own, { DEV_SERVER_URL: `http://127.0.0.1:${port}` })
  try {
    await expect(await developed.firstWindow()).toHaveTitle('dev')
    const isShown = await developed.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.isMenuBarVisible(),
    )
    expect(isShown).toBe(false)
  } finally {
    await developed.close()
    server.close()
    await own.remove()
  }
})

test('the app never fetches a dictionary to check spelling', async () => {
  const isChecking = await app.evaluate(({ session }) =>
    session.defaultSession.isSpellCheckerEnabled(),
  )
  expect(isChecking).toBe(false)
})
