import { describe, expect, it } from 'vitest'

import { movedAlong } from './names.ts'
import { NoteIndex } from './note-index.ts'

function indexOf(notes: Record<string, string>): NoteIndex {
  const index = new NoteIndex()
  for (const [path, text] of Object.entries(notes)) index.set(path, text)
  return index
}

describe('resolving a link', () => {
  const index = indexOf({
    'Plan.md': '',
    'work/Plan.md': '',
    'work/old/Plan.md': '',
    'home/Kế hoạch.md': '',
  })

  it('takes the note beside, then the one closest to the top', () => {
    expect(index.resolve('Plan', 'work/x.md')).toBe('work/Plan.md')
    expect(index.resolve('Plan', 'home/x.md')).toBe('Plan.md')
  })

  it('takes a path, whole or its end, and a leading slash for the top', () => {
    expect(index.resolve('work/Plan', 'x.md')).toBe('work/Plan.md')
    expect(index.resolve('old/Plan', 'x.md')).toBe('work/old/Plan.md')
    expect(index.resolve('/Plan', 'work/x.md')).toBe('Plan.md')
    expect(index.resolve('ork/Plan', 'x.md')).toBeNull()
  })

  it('does not mind the case, the encoding of an accent, or the extension', () => {
    expect(index.resolve('kế HOẠCH.md'.normalize('NFD'), 'x.md')).toBe('home/Kế hoạch.md')
  })

  it('finds nothing for a note that is not there, or is gone', () => {
    const gone = indexOf({ 'a.md': '' })
    gone.remove('a.md')
    expect([index.resolve('Nope', 'x.md'), gone.resolve('a', 'x.md')]).toEqual([null, null])
  })
})

describe('the notes that name a note', () => {
  it('lists each once, by title, without the note itself', () => {
    const index = indexOf({
      'A.md': '[[A]]',
      'z/B.md': '[[A]] [[A#x]]',
      'C.md': 'A',
      'D.md': '`[[A]]`',
      'a/E.md': '[[a]]',
    })
    expect(index.linksTo('A.md')).toEqual(['z/B.md', 'a/E.md'])
  })

  it('forgets the links a new text no longer has', () => {
    const index = indexOf({ 'A.md': '', 'B.md': '[[A]]' })
    index.set('B.md', 'nothing')
    expect(index.linksTo('A.md')).toEqual([])
  })
})

describe('renaming', () => {
  it('rewrites the links to the note, and names only the notes that change', () => {
    const index = indexOf({
      'Old.md': 'me: [[Old]]',
      'B.md': '[[Old#H|shown]] and [[Other]]',
      'C.md': '`[[Old]]`',
      'Other.md': '',
    })
    expect(index.editsForRename('Old.md', 'New.md')).toEqual([
      { path: 'New.md', text: 'me: [[New]]' },
      { path: 'B.md', text: '[[New#H|shown]] and [[Other]]' },
    ])
  })

  it('leaves alone the links that still lead to a note moved to another folder', () => {
    const index = indexOf({ 'A.md': '', 'B.md': '[[A]] [[/A]]' })
    expect(index.editsForRename('A.md', 'sub/A.md')).toEqual([
      { path: 'B.md', text: '[[A]] [[A]]' },
    ])
  })

  it('names the folder when the new title is taken elsewhere', () => {
    const index = indexOf({ 'A.md': '', 'sub/New.md': '', 'sub/B.md': '[[A]]' })
    expect(index.editsForRename('A.md', 'New.md')).toEqual([{ path: 'sub/B.md', text: '[[/New]]' }])
  })

  it('keeps the links to a namesake on the namesake', () => {
    const index = indexOf({ 'x/A.md': '', 'B.md': '', 'C.md': '[[A]]' })
    expect(index.editsForRename('B.md', 'A.md')).toEqual([{ path: 'C.md', text: '[[x/A]]' }])
  })

  it('leaves alone a link to another note, however it is written', () => {
    const index = indexOf({ 'A.md': '', 'sub/B.md': '', 'C.md': '[[b]] [[sub/B.md]] [[A]]' })
    expect(index.editsForRename('A.md', 'New.md')).toEqual([
      { path: 'C.md', text: '[[b]] [[sub/B.md]] [[New]]' },
    ])
  })

  it('leaves alone a link that led nowhere, even when the new name is what it says', () => {
    const index = indexOf({ 'A.md': '', 'C.md': '[[New]] [[Nowhere]] [[A]]' })
    expect(index.editsForRename('A.md', 'New.md')).toEqual([
      { path: 'C.md', text: '[[New]] [[Nowhere]] [[New]]' },
    ])
  })
})

describe('moving a folder', () => {
  it('rewrites the links that name it, and leaves those that still lead there', () => {
    const index = indexOf({
      'old/A.md': '[[B]] [[old/B]]',
      'old/B.md': '',
      'older/A.md': '',
      'C.md': '[[old/A]] [[B]] [[older/A]]',
    })
    expect(index.editsForMoves(movedAlong('old', 'new'))).toEqual([
      { path: 'new/A.md', text: '[[B]] [[B]]' },
      { path: 'C.md', text: '[[new/A]] [[B]] [[older/A]]' },
    ])
  })

  it('never writes a link that cannot be read back, and says which it could not write', () => {
    const index = indexOf({
      'C#/old/N.md': '',
      'N.md': '',
      'A.md': '![[old/p.png]] [[old/N]]',
      'B.md': '[[old/M]]',
      'old/M.md': '',
      'M.md': '',
    })
    expect(index.editsForMoves(movedAlong('C#/old', 'C#/new'), ['C#/old/p.png'])).toEqual([
      { path: 'A.md', text: '![[new/p.png]] [[new/N]]' },
    ])
    expect(index.editsForMoves(movedAlong('old', 'F#'))).toEqual([
      { path: 'B.md', text: '[[old/M]]', isPartial: true },
    ])
  })

  it('stays quick with thousands of pictures', () => {
    const index = new NoteIndex()
    const pictures = Array.from({ length: 3000 }, (_, n) => `f${n % 50}/Ảnh ${n}.png`)
    for (const [n, picture] of pictures.entries()) index.set(`n${n}.md`, `![[${picture}]]`)
    const started = performance.now()
    expect(index.editsForMoves(movedAlong('f1', 'g'), pictures)).toHaveLength(60)
    expect(performance.now() - started).toBeLessThan(700)
  })

  it('keeps the pictures shown that a note names by their folder', () => {
    const index = indexOf({
      'C.md': '![[old/a.png|x]] ![[b.png]] ![[none/a.png]]',
      'old/D.md': '![[b.png]]',
    })
    const pictures = ['old/a.png', 'old/b.png']
    expect(index.editsForMoves(movedAlong('old', 'new/deep'), pictures)).toEqual([
      { path: 'C.md', text: '![[new/deep/a.png|x]] ![[b.png]] ![[none/a.png]]' },
    ])
  })
})

describe('search', () => {
  const index = indexOf({
    'Đường đi Đà Lạt.md': 'nothing',
    'Chuyến đi.md': '# Chuyến\nMùa hè này đi Đà Lạt bằng xe máy\nhết',
    'Đà Lạt.md': '',
    'Đà Lạt 2.md': '',
    'Khác.md': 'Đà Nẵng',
  })

  it('finds with or without accents, by name first, then by content with its line', () => {
    const found = [
      { path: 'Đà Lạt.md', snippet: null },
      { path: 'Đà Lạt 2.md', snippet: null },
      { path: 'Đường đi Đà Lạt.md', snippet: null },
      { path: 'Chuyến đi.md', snippet: 'Mùa hè này đi Đà Lạt bằng xe máy' },
    ]
    expect(index.search('da lat', 10)).toEqual(found)
    expect(index.search('  ĐÀ   Lạt ', 10)).toEqual(found)
    expect(index.search('đà lạt'.normalize('NFD'), 2)).toEqual(found.slice(0, 2))
  })

  it('asks for every word, in the name or in the content', () => {
    expect(index.search('chuyen may', 10).map(({ path }) => path)).toEqual(['Chuyến đi.md'])
    expect(index.search('lat nang', 10)).toEqual([])
    expect(index.search('  ', 10)).toEqual([])
  })

  it('stays quick on long notes that hold the word at their end', () => {
    const long = `${'Một dòng có dấu.\n'.repeat(6000)}ĐÍCH đây`
    const many = indexOf(
      Object.fromEntries(Array.from({ length: 50 }, (_, n) => [`${n}.md`, long])),
    )
    const started = performance.now()
    expect(many.search('dich', 50)[0]?.snippet).toBe('ĐÍCH đây')
    expect(performance.now() - started).toBeLessThan(700)
  })

  it('cuts a long line around the word', () => {
    const long = indexOf({ 'A.md': `${'a '.repeat(500)}ĐÍCH ${'b '.repeat(500)}` })
    const [found] = long.search('dich', 1)
    expect(found?.snippet).toContain('ĐÍCH')
    expect(found?.snippet?.length).toBeLessThanOrEqual(120)
  })
})

it('stays quick with ten thousand notes', () => {
  const index = new NoteIndex()
  const body = 'Một đoạn văn có dấu tiếng Việt. '.repeat(30)
  for (let n = 0; n < 10_000; n += 1)
    index.set(`f${n % 50}/Note ${n}.md`, `${body}[[Note ${(n * 7) % 10_000}]]`)
  const timed = (work: () => unknown) => {
    const started = performance.now()
    work()
    return performance.now() - started
  }
  expect(timed(() => index.search('viet doan', 20))).toBeLessThan(500)
  expect(timed(() => index.linksTo('f1/Note 1.md'))).toBeLessThan(500)
  expect(timed(() => index.editsForRename('f1/Note 1.md', 'f1/Renamed.md'))).toBeLessThan(1500)
}, 30_000)

describe('the graph of links', () => {
  const graphOf = (notes: Record<string, string>) => {
    const index = new NoteIndex()
    for (const [path, text] of Object.entries(notes)) index.set(path, text)
    const { notes: paths, links } = index.graph()
    return { paths, links: links.map(([from, to]) => `${paths[from] ?? ''} ${paths[to] ?? ''}`) }
  }

  it('joins the notes that name each other once, wherever the link leads from its folder', () => {
    expect(
      graphOf({
        'b.md': '[[a]] [[A|x]] [[a#part]]',
        'a.md': '[[b]]',
        'f/a.md': '',
        'f/c.md': '[[a]]',
      }),
    ).toEqual({
      paths: ['a.md', 'b.md', 'f/a.md', 'f/c.md'],
      links: ['a.md b.md', 'f/a.md f/c.md'],
    })
  })

  it('holds no picture, no note that does not exist, no link to itself or in code', () => {
    expect(
      graphOf({ 'a.md': '![[p.png]] [[none]] [[a]] `[[b]]`\n```\n[[b]]\n```', 'b.md': '' }),
    ).toEqual({ paths: ['a.md', 'b.md'], links: [] })
  })
})
