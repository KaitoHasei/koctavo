import { EditorView } from '@codemirror/view'
import { afterEach, expect, it, vi } from 'vitest'

import { fakeSurroundings } from './fake-surroundings'
import { PictureWidget } from './widgets'

const view = new EditorView()
const made: HTMLImageElement[] = []

const createElement = document.createElement.bind(document)
vi.spyOn(document, 'createElement').mockImplementation((name: string) => {
  const element = createElement(name)
  if (element instanceof HTMLImageElement) made.push(element)
  return element
})

afterEach(() => {
  made.length = 0
})

function vaultWith(address: string | null) {
  const file = { address }
  const around = fakeSurroundings({
    pictureAt: (target) => target,
    pictureUrl: () => Promise.resolve(file.address),
  })
  const draw = () => new PictureWidget('p.png', 'p', around).toDOM(view)
  return { file, draw }
}

const answered = () => new Promise((resolve) => setTimeout(resolve))

async function arrives(width: number, height: number, which = -1): Promise<void> {
  await answered()
  const image = made.at(which)
  if (!image) throw new Error('no picture was asked for')
  Object.defineProperties(image, {
    naturalWidth: { value: width },
    naturalHeight: { value: height },
  })
  image.dispatchEvent(new Event('load'))
}

it('gives a picture no room among the words until its size is known', async () => {
  const frame = vaultWith('app://p?1').draw()
  await answered()
  expect(frame.querySelector('img')?.style.height).toBe('0px')
  await arrives(400, 300)
  expect(frame.querySelector('img')).toHaveAttribute('src', 'app://p?1')
  expect(frame.querySelector('img')?.style.height).toBe('')
})

it('draws a picture seen before at once, in the room it took', async () => {
  const { draw } = vaultWith('app://p?1')
  draw()
  await arrives(400, 300)
  const image = draw().querySelector('img')
  expect(image).toHaveAttribute('src', 'app://p?1')
  expect(image).toHaveAttribute('width', '400')
  expect(image).toHaveAttribute('height', '300')
})

it('replaces a picture seen before when its file has changed since', async () => {
  const { file, draw } = vaultWith('app://p?1')
  draw()
  await arrives(400, 300)
  file.address = 'app://p?2'
  const frame = draw()
  await arrives(200, 100)
  expect(frame.querySelectorAll('img')).toHaveLength(1)
  expect(frame.querySelector('img')).toHaveAttribute('src', 'app://p?2')
  expect(draw().querySelector('img')).toHaveAttribute('height', '100')
})

it('keeps the new picture when the old one arrives after it', async () => {
  const { file, draw } = vaultWith('app://p?1')
  draw()
  await arrives(400, 300)
  file.address = 'app://p?2'
  const frame = draw()
  await arrives(200, 100)
  await arrives(400, 300, -2)
  expect(frame.querySelector('img')).toHaveAttribute('src', 'app://p?2')
  expect(draw().querySelector('img')).toHaveAttribute('src', 'app://p?2')
})

it('says a picture is missing, and forgets it, when its file is gone', async () => {
  const { file, draw } = vaultWith('app://p?1')
  draw()
  await arrives(400, 300)
  file.address = null
  const frame = draw()
  await arrives(400, 300)
  expect(frame).toHaveTextContent('p.png')
  expect(draw().querySelector('img')).toBeNull()
})
