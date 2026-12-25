import { join, resolve } from 'node:path'

import { expect, it } from 'vitest'

import { windowFile } from './window-files.ts'

const ROOT = resolve('dist/window')

it('serves the files of the window, with their type', () => {
  expect(windowFile(ROOT, 'app://window/assets/a.js')).toEqual({
    path: join(ROOT, 'assets', 'a.js'),
    type: 'text/javascript; charset=utf-8',
  })
})

it.each([
  'app://window/%2e%2e%2fsecret.js',
  'app://window/..%5c..%5csecret.js',
  'app://window/a.exe',
  'app://window/%zz.js',
  'app://other/index.html',
  'file:///index.html',
  'nonsense',
])('serves nothing for %s', (url) => {
  expect(windowFile(ROOT, url)).toBeNull()
})
