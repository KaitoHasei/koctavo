import { describe, expect, it } from 'vitest'

import { matches, snippet } from './search.ts'

it('finds a name by its words, in any order, with or without accents', () => {
  expect(matches('Đường đi Đà Lạt', 'lat duong')).toBe(true)
  expect(matches('Đường đi Đà Lạt', 'lat bien')).toBe(false)
  expect(matches('anything', ' ')).toBe(true)
})

describe('the piece of a note shown for a word', () => {
  it('is the whole line when it is short, with nothing added', () => {
    expect(snippet('một\r\nhai ba bốn\r\nnăm', 'ba')).toBe('hai ba bốn')
  })

  it('is cut between words, and says at which end', () => {
    const before = 'những chữ đứng ở phía trước khá là dài'
    const after = 'và những chữ đứng ở phía sau còn dài hơn nữa '.repeat(5).trim()
    const whole = `${before} ĐÍCH ${after}`
    const atEnd = snippet(`${before} ĐÍCH`, 'dich')
    const atStart = snippet(`ĐÍCH ${after}`, 'dich')
    const inside = snippet(whole, 'dich')
    expect(atEnd).toBe('…đứng ở phía trước khá là dài ĐÍCH')
    expect(atStart.startsWith('ĐÍCH và')).toBe(true)
    expect(atStart.endsWith('…')).toBe(true)
    expect(inside.startsWith('…đứng ở') && inside.endsWith('…')).toBe(true)
    for (const cut of [atEnd, atStart, inside]) {
      expect(cut.length).toBeLessThanOrEqual(120)
      expect(` ${whole} `).toContain(` ${cut.replaceAll('…', '')} `)
    }
  })

  it.each(Array.from({ length: 12 }, (_, more) => more))(
    'is cut between words wherever the cut falls: %i letters further',
    (more) => {
      const words = 'những chữ đứng ở đây '.repeat(12)
      const whole = `${words}${'y'.repeat(more)} đích ${'y'.repeat(more)} ${words}`
      const cut = snippet(whole, 'dich')
      expect(cut).toMatch(/^….* đích .*…$/)
      expect(` ${whole} `).toContain(` ${cut.slice(1, -1)} `)
    },
  )

  it('still shows a word inside one too long to keep whole', () => {
    const cut = snippet(`${'a'.repeat(300)}đích${'b'.repeat(300)}`, 'dich')
    expect(cut).toMatch(/^…a+đích/)
    expect(cut).toMatch(/đíchb+…$/)
    expect(cut.length).toBeLessThanOrEqual(120)
  })

  it.each(['', 'a', 'aa'])('never cuts a letter in half, %j further', (more) => {
    const pictures = '📝'.repeat(100)
    expect(snippet(`${pictures}${more}đích${more}${pictures}`, 'dich').isWellFormed()).toBe(true)
    const accents = 'ế'.normalize('NFD').repeat(60)
    expect(snippet(`${accents}${more}đích`, 'dich')).toMatch(/^…e/)
  })

  it.each([
    ['## Tiêu đề đích', 'Tiêu đề đích'],
    ['- [ ] **việc** đích', 'việc đích'],
    ['> _lời_ ~~cũ~~ đích', 'lời cũ đích'],
    ['<u>**việc** cần</u> đích', 'việc cần đích'],
    ['**a *b* c** đích ***d***', 'a b c đích d'],
    ['xem [[Kế hoạch]] và [[Ngân sách|tiền]] đích', 'xem Kế hoạch và tiền đích'],
    ['![[ảnh.png]] đích [trang](https://a.vn)', 'ảnh.png đích trang'],
    ['chạy `a **b**` đích', 'chạy a **b** đích'],
    ['1. [ ] việc đích', 'việc đích'],
    ['>lời đích', 'lời đích'],
    ['giữ \\*sao\\* đích', 'giữ *sao* đích'],
    ['[a](https://a.vn/x_(y)) đích', 'a đích'],
    ['[a](http://x/a\\_b) và `code` đích', 'a và code đích'],
    ['[[a `x` b|tên]] và `code` đích', 'tên và code đích'],
    ['tên_biến_dài 2*3*4 đích', 'tên_biến_dài 2*3*4 đích'],
  ])('leaves out the marks of %j', (line, seen) => {
    expect(snippet(line, 'dich')).toBe(seen)
  })

  it('leaves a block of code as it is written', () => {
    expect(snippet('```\na[[1]] ** đích\n```', 'dich')).toBe('a[[1]] ** đích')
  })

  it('shows the marks when the word is found only among them', () => {
    expect(snippet('xem [[Đích|đó]] nhé', 'dich')).toBe('xem [[Đích|đó]] nhé')
    expect(snippet('[trang](https://dich.vn)', 'dich')).toBe('[trang](https://dich.vn)')
  })

  it('stays quick on one long line full of marks', () => {
    const line = `${'**a [[b [c](d _e ~~f `g '.repeat(5000)}đích`
    const started = performance.now()
    expect(snippet(line, 'dich')).toContain('đích')
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
