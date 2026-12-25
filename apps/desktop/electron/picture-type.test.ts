import { expect, it } from 'vitest'

import { pictureType } from './picture-type.ts'

const of = (text: string) => Buffer.from(text, 'latin1')

it('tells a picture by its first bytes, not by its name', () => {
  expect(pictureType(of('\x89PNG\r\n\x1A\nx'))).toBe('png')
  expect(pictureType(of('\xFF\xD8\xFF\xE0'))).toBe('jpg')
  expect(pictureType(of('GIF87a'))).toBe('gif')
  expect(pictureType(of('GIF89a'))).toBe('gif')
  expect(pictureType(of('RIFF1234WEBPVP8 '))).toBe('webp')
  expect(['', 'RIFF1234WAVE', '<svg/>', 'MZ'].map((text) => pictureType(of(text)))).toEqual([
    null,
    null,
    null,
    null,
  ])
})
