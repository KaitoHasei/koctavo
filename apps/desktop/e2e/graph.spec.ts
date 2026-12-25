import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { type ElectronApplication, expect, type Page, test } from '@playwright/test'

import { choosing, launch, newPlace, type Place } from './launch.ts'

let place: Place
let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  place = await newPlace()
  await writeFile(join(place.root, 'a.md'), '[[b]]')
  await writeFile(join(place.root, 'b.md'), '')
  await writeFile(join(place.root, 'alone.md'), '')
  app = await launch(place)
  page = await app.firstWindow()
  await choosing(app, place.root)
  await page.getByRole('button', { name: 'Chọn thư mục' }).click()
  await page.getByRole('button', { name: 'Sơ đồ liên kết' }).click()
})

test.afterEach(async () => {
  await app.close().catch(() => null)
  await place.remove()
})

const graph = () => page.getByRole('img', { name: /Sơ đồ liên kết/ })

const pixels = () =>
  graph().evaluate((canvas: HTMLCanvasElement) => {
    if (canvas.width === 0) return 0
    const { data } = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height) ?? {
      data: [],
    }
    let drawn = 0
    for (let at = 3; at < data.length; at += 4) if (data[at]) drawn += 1
    return drawn
  })

const noteUnderMouse = () =>
  graph().evaluate((canvas) => {
    const { left, top, width, height } = canvas.getBoundingClientRect()
    for (let y = top + 10; y < top + height; y += 14)
      for (let x = left + 10; x < left + width; x += 14) {
        canvas.dispatchEvent(
          new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }),
        )
        if ((canvas as HTMLElement).style.cursor === 'pointer') return { x, y }
      }
    throw new Error('no note found')
  })

test('the graph is drawn, moved without opening anything, and a click opens a note', async () => {
  await expect(graph()).toHaveAccessibleName('Sơ đồ liên kết: 3 ghi chú, 1 liên kết')
  await expect.poll(pixels).toBeGreaterThan(100)
  await page.waitForTimeout(1500)
  const start = await noteUnderMouse()
  const box = await graph().boundingBox()
  const corner = { x: (box?.x ?? 0) + 12, y: (box?.y ?? 0) + 12 }
  await page.mouse.move(corner.x, corner.y)
  await page.mouse.down()
  await page.mouse.move(corner.x + 80, corner.y + 40, { steps: 4 })
  await page.mouse.up()
  await expect(graph()).toBeVisible()
  await page.mouse.click(start.x + 80, start.y + 40)
  await expect(page.getByRole('textbox', { name: 'Tên ghi chú' })).toHaveValue(/^(a|b|alone)$/)
  await expect(graph()).toBeHidden()
})

const isNoteAt = (x: number, y: number) =>
  graph().evaluate(
    (canvas, at) => {
      canvas.dispatchEvent(
        new PointerEvent('pointermove', { clientX: at.x, clientY: at.y, bubbles: true }),
      )
      return (canvas as HTMLElement).style.cursor === 'pointer'
    },
    { x, y },
  )

test('a note is dragged where the mouse goes, and glides on when it is thrown', async () => {
  await still()
  const start = await noteUnderMouse()
  const drag = async (rest: number) => {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(start.x + 90, start.y + 70, { steps: 8 })
    await page.waitForTimeout(rest)
    await page.mouse.up()
  }
  await drag(200)
  expect(await isNoteAt(start.x + 90, start.y + 70)).toBe(true)
  expect(await isNoteAt(start.x, start.y)).toBe(false)
  await page.mouse.move(start.x + 90, start.y + 70)
  await page.mouse.down()
  await page.mouse.move(start.x, start.y, { steps: 3 })
  await page.mouse.up()
  await page.waitForTimeout(250)
  expect(await isNoteAt(start.x, start.y)).toBe(false)
  await expect(graph()).toBeVisible()
  await still()
})

test('the graph follows a link another program writes', async () => {
  await expect(graph()).toHaveAccessibleName(/3 ghi chú, 1 liên kết/)
  await writeFile(join(place.root, 'alone.md'), '[[a]]')
  await expect(graph()).toHaveAccessibleName(/3 ghi chú, 2 liên kết/)
})

const picture = () => graph().evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())

async function still(): Promise<string> {
  let before = ''
  await expect
    .poll(
      async () => {
        const now = await picture()
        const isStill = now === before
        before = now
        return isStill
      },
      { intervals: [300], timeout: 10_000 },
    )
    .toBe(true)
  return before
}

test('the graph is moved by the arrows, zoomed by the buttons, and fitted again', async () => {
  const first = await still()
  const start = await noteUnderMouse()
  await page.mouse.move(start.x, start.y)
  const pointed = await still()
  expect(pointed).not.toBe(first)
  await page.mouse.move(5, 5)
  expect(await still()).toBe(first)

  await graph().focus()
  await page.keyboard.press('ArrowLeft')
  await still()
  expect((await noteUnderMouse()).x).toBeGreaterThan(start.x + 40)
  await page.mouse.move(5, 5)
  await graph().dispatchEvent('pointerleave')
  await page.getByRole('button', { name: 'Phóng to' }).click()
  const near = await still()
  await page.getByRole('button', { name: 'Thu nhỏ' }).click()
  expect(await still()).not.toBe(near)
  await page.getByRole('button', { name: 'Xem vừa khung' }).click()
  await graph().hover({ position: { x: 2, y: 2 } })
  expect(await still()).toBe(first)
})

test('no point moves when a note changes and its links do not', async () => {
  const numbers = Array.from({ length: 400 }, (_, at) => at)
  await Promise.all(
    numbers.map((at) =>
      writeFile(join(place.root, `n${at}.md`), `[[n${Math.floor(at / 3)}]] [[a]]`),
    ),
  )
  await expect(graph()).toHaveAccessibleName(/403 ghi chú/)
  await still()
  const pictures = page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const seen = new Set<string>()
    const until = performance.now() + 1500
    while (performance.now() < until) {
      seen.add(canvas?.toDataURL() ?? '')
      await new Promise(requestAnimationFrame)
    }
    return seen.size
  })
  await writeFile(join(place.root, 'a.md'), 'more [[b]]')
  expect(await pictures).toBe(1)
})

test('the graph stays whole and sharp on a screen with smaller pixels', async () => {
  await still()
  const size = await graph().evaluate(({ clientWidth, clientHeight }) => [
    clientWidth,
    clientHeight,
  ])
  const start = await noteUnderMouse()
  const { innerWidth: width, innerHeight: height } = await page.evaluate(() => ({
    innerWidth,
    innerHeight,
  }))
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: false,
  })
  await page.getByRole('button', { name: 'Xem vừa khung' }).click()
  await still()
  expect(
    await graph().evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]),
  ).toEqual(size.map((one) => one * 2))
  const again = await noteUnderMouse()
  expect(Math.hypot(again.x - start.x, again.y - start.y)).toBeLessThan(15)
})
