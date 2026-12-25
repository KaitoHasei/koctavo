import { describe, expect, it } from 'vitest'

import { forEditing, forStoring } from './endings.ts'

describe('the line endings and the mark of a file', () => {
  it('are not shown to the editor', () => {
    expect(forEditing('\uFEFFa\r\nb\rc\n')).toBe('a\nb\nc\n')
  })

  it.each(['', 'a', '\uFEFF', '\uFEFFa\r\nb\r\n', 'a\r\nb\nc\rd\n\r\n', '\r\r\n\n'])(
    'come back as they were when nothing changed: %j',
    (stored) => {
      expect(forStoring(forEditing(stored), stored)).toBe(stored)
    },
  )

  it('are given to the new lines', () => {
    expect(forStoring('a\nnew\nb\n', '\uFEFFa\r\nb\r\n')).toBe('\uFEFFa\r\nnew\r\nb\r\n')
    expect(forStoring('a\nb', 'a')).toBe('a\nb')
    expect(forStoring('a\nB\nC\nd', 'a\nb\r\nc\r\nd')).toBe('a\nB\r\nC\r\nd')
  })

  it('stay on the lines around the change when they are mixed', () => {
    const stored = 'a\nb\r\nc\r\nd\ne'
    expect(forStoring('a\nB\nx\nc\nd\ne', stored)).toBe('a\nB\nx\nc\r\nd\ne')
    expect(forStoring('a\nd\ne', stored)).toBe('a\nd\ne')
  })
})
