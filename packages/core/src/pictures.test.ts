import { expect, it } from 'vitest'

import {
  isPicture,
  isTooLarge,
  pictureFor,
  pictureTitle,
  renamedPicture,
  titleForPicture,
} from './pictures.ts'

it('takes for a picture what the window can show, and never a drawing with code in it', () => {
  expect(['a.PNG', 'a.jpeg', 'a.webp'].every(isPicture)).toBe(true)
  expect(['a.svg', 'a.png.md', 'png'].some(isPicture)).toBe(false)
})

it('refuses more than fifty megabytes', () => {
  expect(isTooLarge(50 * 1024 * 1024)).toBe(false)
  expect(isTooLarge(50 * 1024 * 1024 + 1)).toBe(true)
})

it('takes the picture beside the note, then the one closest to the top', () => {
  const pictures = ['deep/er/a.png', 'x/a.png', 'work/a.png', 'work/ba.png']
  expect(pictureFor('A.png', 'work/Note.md', pictures)).toBe('work/a.png')
  expect(pictureFor('a.png', 'Note.md', pictures)).toBe('x/a.png')
  expect(pictureFor('er/a.png', 'Note.md', pictures)).toBe('deep/er/a.png')
  expect(pictureFor('a.png', 'Note.md', ['ba.png'])).toBeNull()
})

it('is renamed in its folder and keeps its extension, typed or not', () => {
  const renamed = (path: string, typed: string) =>
    renamedPicture(path, titleForPicture(path, typed))
  expect(pictureTitle('a/Ảnh 1.2.PNG')).toBe('Ảnh 1.2')
  expect(renamed('a/x.PNG', 'Biển')).toBe('a/Biển.PNG')
  expect(renamed('x.jpg', 'Biển.JPG')).toBe('Biển.jpg')
  expect(renamed('x.jpg', 'v1.png')).toBe('v1.png.jpg')
})
