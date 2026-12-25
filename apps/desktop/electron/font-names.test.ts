import { expect, it } from 'vitest'

import { sortedFonts } from './font-names.ts'

it('lists each family once, in order, and only what can be a name', () => {
  expect(sortedFonts(['Verdana', 'Arial', 'Arial', '', 4, 'a\nb', 'x'.repeat(300)])).toEqual([
    'Arial',
    'Verdana',
  ])
  expect(sortedFonts('Arial')).toEqual([])
})
