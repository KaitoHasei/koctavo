import { afterEach, expect, it, vi } from 'vitest'

import { followSystemTheme } from './follow-system'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('is dark when the system is, follows it when it changes, and stops when told', () => {
  const system = Object.assign(new EventTarget(), { matches: true })
  vi.stubGlobal('matchMedia', () => system)
  const root = document.createElement('html')
  const turn = (isDark: boolean) => {
    system.matches = isDark
    system.dispatchEvent(new Event('change'))
  }
  const stop = followSystemTheme(root)
  expect(root).toHaveClass('dark')
  turn(false)
  expect(root).not.toHaveClass('dark')
  stop()
  turn(true)
  expect(root).not.toHaveClass('dark')
})
