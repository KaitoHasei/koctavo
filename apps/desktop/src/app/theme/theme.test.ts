import brand from '@app/brand/tokens.css?raw'
import { describe, expect, it } from 'vitest'

import { contrastRatio, readThemeColors } from './contrast'
import theme from './theme.css?raw'

const TEXT = [
  ['foreground', 'background'],
  ['foreground', 'sidebar'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'sidebar'],
  ['muted-foreground', 'muted'],
  ['primary-foreground', 'primary'],
  ['destructive-foreground', 'destructive'],
  ['link', 'background'],
  ['link', 'card'],
  ['link', 'muted'],
  ['code-keyword', 'muted'],
  ['code-string', 'muted'],
  ['code-number', 'muted'],
  ['code-name', 'muted'],
] as const

const SIGNS = [
  ['destructive', 'background'],
  ['success', 'background'],
  ['warning', 'background'],
  ['mark-stone', 'background'],
  ['mark-stone', 'sidebar'],
  ['ring', 'background'],
] as const

describe.each([':root', '.dark'])('the colors of %s', (selector) => {
  const colors = readThemeColors(theme, readThemeColors(brand, {}, selector), selector)
  const ratio = (over: string, under: string) =>
    contrastRatio(colors[over] ?? 'missing', colors[under] ?? 'missing')

  it.each(TEXT)('let %s be read on %s', (over, under) => {
    expect(ratio(over, under)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(SIGNS)('let %s be seen on %s', (over, under) => {
    expect(ratio(over, under)).toBeGreaterThanOrEqual(3)
  })
})
