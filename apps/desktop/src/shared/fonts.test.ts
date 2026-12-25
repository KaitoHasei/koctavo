import { expect, it } from 'vitest'

import { applyFont } from './fonts'

it('puts the font before the one of the app, and takes it away again', () => {
  const page = document.createElement('html')
  const chosen = () => page.style.getPropertyValue('--app-font')
  applyFont(page, 'Times New Roman')
  expect(chosen()).toBe('"Times New Roman", var(--brand-font-sans)')
  applyFont(page, 'a"; color: red; \\')
  expect(chosen()).toBe('"a\\"; color: red; \\\\", var(--brand-font-sans)')
  expect(page.style).toHaveLength(1)
  applyFont(page, '')
  expect(chosen()).toBe('')
})
