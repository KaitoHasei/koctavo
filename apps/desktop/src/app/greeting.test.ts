import { expect, it } from 'vitest'

import { greetingAt } from './greeting'

it('greets by the hour, the night being still the evening', () => {
  const hours = [3, 4, 10, 11, 12, 13, 17, 18, 23, 0]
  expect(hours.map(greetingAt)).toEqual([
    'evening',
    'morning',
    'morning',
    'noon',
    'noon',
    'afternoon',
    'afternoon',
    'evening',
    'evening',
    'evening',
  ])
})
