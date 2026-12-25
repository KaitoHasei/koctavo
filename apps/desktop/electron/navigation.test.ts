import { expect, it } from 'vitest'

import { mayAsk } from './navigation.ts'

it('lets only the main frame, on a page of the app, ask', () => {
  const main = { url: 'app://window/index.html' }
  expect(mayAsk(main, main, 'app://window')).toBe(true)
  expect(mayAsk({ url: main.url }, main, 'app://window')).toBe(false)
  expect(mayAsk(null, main, 'app://window')).toBe(false)
  for (const url of ['https://a.vn/', 'app://window.evil/', 'app://vault/a.png'])
    expect(mayAsk({ url }, { url }, 'app://window')).toBe(false)
  const elsewhere = { url: 'app://vault/a.png' }
  expect(mayAsk(elsewhere, elsewhere, 'app://window')).toBe(false)
})
