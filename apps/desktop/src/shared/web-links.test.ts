import { expect, it } from 'vitest'

import { opensInBrowser, webAddress } from './web-links'

it.each(['https://a.vn/x', 'http://a.vn', 'mailto:a@b.vn'])('sends %s to the browser', (url) => {
  expect(opensInBrowser(url)).toBe(true)
})

it.each([
  'file:///C:/Windows/x.exe',
  'javascript:alert(1)',
  ' java\nscript:alert(1)',
  'ms-settings:',
  'smb://a/b',
  '',
  'a',
])('opens nothing for %j', (url) => {
  expect(opensInBrowser(url)).toBe(false)
})

it.each([
  ['https://a.vn/x', 'https://a.vn/x'],
  [' a.vn/trang?b=1 ', 'https://a.vn/trang?b=1'],
  ['a.vn:8080/x', 'https://a.vn:8080/x'],
  ['http://localhost:3000', 'http://localhost:3000'],
  ['ai@a.vn', 'mailto:ai@a.vn'],
  ['https://a.vn/x_(y) z', 'https://a.vn/x_%28y%29%20z'],
])('makes an address of %j', (typed, address) => {
  expect(webAddress(typed)).toBe(address)
})

it.each([
  'javascript:alert(1)',
  'JavaScript:1',
  'file:///C:/x',
  'data:text/html,x',
  'words',
  'a b',
  '',
])('makes none of %j', (typed) => {
  expect(webAddress(typed)).toBeNull()
})
