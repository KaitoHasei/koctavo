import { expect, it } from 'vitest'

import { rowsOf } from './rows'

const named = (open: string[]) =>
  rowsOf(
    {
      folders: ['b', 'b/deep', 'Ấm'],
      notes: ['z.md', 'Đường.md', 'n 10.md', 'n 2.md', 'b/x.md'],
      pictures: ['a.png', 'b/y.jpg'],
    },
    (path) => open.includes(path),
  ).map(({ name, level }) => `${'-'.repeat(level)}${name}`)

it('puts folders first, then notes, then pictures, by name as a Vietnamese reader sorts and counts', () => {
  expect(named([])).toEqual(['Ấm', 'b', 'Đường', 'n 2', 'n 10', 'z', 'a.png'])
})

it('shows what an open folder holds under it', () => {
  expect(named(['b'])).toEqual([
    'Ấm',
    'b',
    '-deep',
    '-x',
    '-y.jpg',
    'Đường',
    'n 2',
    'n 10',
    'z',
    'a.png',
  ])
})
