import { describe, expect, it } from 'vitest'

import { findUnderlines } from './underlines.ts'

const found = (text: string) => findUnderlines(text).map(({ from, to }) => text.slice(from, to))

describe('underlined words', () => {
  it('are those between the two tags, over a line break too', () => {
    expect(found('a <u>b **c**</u> d <u>e\nf</u>')).toEqual(['<u>b **c**</u>', '<u>e\nf</u>'])
  })

  it('are none in code, over an empty line, when empty, or without both tags', () => {
    expect(found('`<u>a</u>`\n\n```\n<u>b</u>\n```')).toEqual([])
    expect(found('<u>a\n\nb</u> <u></u> <u>c </u')).toEqual([])
    expect(found('<u onclick="x">a</u>')).toEqual([])
  })

  it('are the inner ones when tags are left open, and take no time on a hostile note', () => {
    expect(found('<u>a <u>b</u>')).toEqual(['<u>b</u>'])
    const start = performance.now()
    expect(found('<u>'.repeat(200_000))).toEqual([])
    expect(performance.now() - start).toBeLessThan(1500)
  })
})
