import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

let place: Place
let app: ElectronApplication
let page: Page

const HEIGHT = 300

test.beforeEach(async () => {
  place = await newPlace()
  app = await launch(place)
  page = await app.firstWindow()
  const drawn = await page.evaluate((height) => {
    const canvas = document.createElement('canvas')
    canvas.width = 400
    canvas.height = height
    canvas.getContext('2d')?.fillRect(0, 0, 400, height)
    return canvas.toDataURL('image/png').split(',')[1] ?? ''
  }, HEIGHT)
  await writeFile(join(place.root, 'p.png'), Buffer.from(drawn, 'base64'))
  await writeFile(join(place.root, 'a.md'), `một\n\n![[p.png]]\n\n${'hai ba bốn\n\n'.repeat(500)}`)
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await page.getByRole('treeitem', { name: 'a', exact: true }).click()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

test('a picture scrolled back to takes its whole room from the first moment', async () => {
  const picture = page.locator('.cm-picture')
  const image = picture.getByRole('img', { name: 'p.png' })
  const heightOf = () => image.evaluate((one) => one.getBoundingClientRect().height)
  await expect.poll(heightOf).toBe(HEIGHT)
  const heights = await page.evaluateHandle(() => {
    const seen: number[] = []
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes) {
          if (!(node instanceof Element)) continue
          const back = node.matches('.cm-picture') ? node : node.querySelector('.cm-picture')
          const line = back?.closest('.cm-line')
          if (line) seen.push(line.getBoundingClientRect().height)
        }
    }).observe(document.body, { childList: true, subtree: true })
    return seen
  })
  await picture.hover()
  await page.mouse.wheel(0, 8000)
  await expect(picture).toHaveCount(0)
  await page.mouse.wheel(0, -8000)
  await expect(image).toBeVisible()
  const seen = await heights.jsonValue()
  expect(seen.length).toBeGreaterThan(0)
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(HEIGHT)
})
