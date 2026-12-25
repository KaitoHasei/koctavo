import { describe, expect, it } from 'vitest'

import {
  folded,
  folderOf,
  foldersAbove,
  freeName,
  freeTitle,
  isNote,
  nameProblem,
  notePath,
  titleFrom,
  titleOf,
  usableName,
} from './names.ts'

describe('names', () => {
  it('reads the title and the folder of a path, and builds it back', () => {
    expect([titleOf('a/b/Kế hoạch.md'), folderOf('a/b/Kế hoạch.md')]).toEqual(['Kế hoạch', 'a/b'])
    expect([titleOf('v1.2.md'), folderOf('v1.2.md')]).toEqual(['v1.2', ''])
    expect([notePath('', 'x'), notePath('a/b', 'x')]).toEqual(['x.md', 'a/b/x.md'])
  })

  it('takes a title typed with its extension for the title', () => {
    expect(['Plan.md', 'Plan.MD.md', 'Plan', 'v1.2'].map(titleFrom)).toEqual([
      'Plan',
      'Plan',
      'Plan',
      'v1.2',
    ])
  })

  it('knows the folders a note is in, the closest first', () => {
    expect(foldersAbove('a/b/c.md')).toEqual(['a/b', 'a'])
    expect(foldersAbove('c.md')).toEqual([])
  })

  it('takes a note by its extension, whatever its case', () => {
    expect([isNote('a.md'), isNote('a.MD'), isNote('a.png'), isNote('md')]).toEqual([
      true,
      true,
      false,
      false,
    ])
  })

  it('takes the two encodings of an accent, and the two cases of a letter, for one name', () => {
    expect(folded('Ế'.normalize('NFD'))).toBe(folded('ế'.normalize('NFC')))
  })

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['a/b', 'character'],
    ['a\\b', 'character'],
    ['what?', 'character'],
    ['a#b', 'character'],
    ['a]]b', 'character'],
    ['a\nb', 'character'],
    ['a\ud800', 'character'],
    ['CON', 'reserved'],
    ['nul.txt', 'reserved'],
    ['.hidden', 'edge'],
    ['..', 'edge'],
    ['end.', 'edge'],
    ['end ', 'edge'],
    [' start', 'edge'],
    ['ế'.repeat(67), 'long'],
  ])('refuses %j: %s', (name, problem) => {
    expect(nameProblem(name)).toBe(problem)
  })

  it.each(['Kế hoạch 2027', 'v1.2', 'console', 'a & b (c)', 'ghi chú 📝', 'ế'.repeat(66)])(
    'accepts %j',
    (name) => {
      expect(nameProblem(name)).toBeNull()
    },
  )

  it('numbers a title that is taken in the folder, in any case or encoding', () => {
    const taken = ['Ế.md'.normalize('NFD'), 'ế 2.md', 'sub/New.md']
    expect(freeTitle('ế', '', taken)).toBe('ế 3')
    expect(freeTitle('New', '', taken)).toBe('New')
    expect(freeTitle('new', 'sub', taken)).toBe('new 2')
  })

  it('numbers a file name before its extension', () => {
    expect(freeName('Ế', '.png', ['ế.PNG', 'ế 2.md'])).toBe('Ế 2.png')
    expect(freeName('a', '.png', ['a.jpg'])).toBe('a.png')
  })
})

it('makes a foreign name one a link and a disk can hold, or gives another', () => {
  expect(usableName('Screenshot [1] #2: a', 'x')).toBe('Screenshot 1 2 a')
  expect(usableName('.hidden. ', 'x')).toBe('hidden')
  expect(['[]', 'CON', 'a'.repeat(300)].map((name) => usableName(name, 'x'))).toEqual([
    'x',
    'x',
    'x',
  ])
})
