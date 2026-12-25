import { expect, it } from 'vitest'

import { forgetClosed, type Memory } from './memory'

it('forgets the text and the undo of the notes whose tab is closed, and only those', () => {
  const memory: Memory = new Map(
    [1, 2, 3].map((id) => [id, { editor: id, scrolled: 0, showsSource: false }]),
  )
  forgetClosed(memory, [{ id: 2 }, { id: 4 }])
  expect([...memory.keys()]).toEqual([2])
})
