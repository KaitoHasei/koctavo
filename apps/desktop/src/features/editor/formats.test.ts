import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'

import { offeredIn, setLink, toggle } from './formats'
import type { Format } from './spans'

function editing(written: string): EditorView {
  const from = written.indexOf('‹')
  const to = written.indexOf('›') - 1
  const doc = written.replace(/[‹›]/g, '')
  return new EditorView({
    state: EditorState.create({
      doc,
      selection: from === -1 ? { anchor: written.length } : EditorSelection.range(from, to),
      extensions: markdown({ base: markdownLanguage }),
    }),
  })
}

function shown({ state }: EditorView): string {
  const { from, to } = state.selection.main
  return `${state.sliceDoc(0, from)}‹${state.sliceDoc(from, to)}›${state.sliceDoc(to)}`
}

function after(written: string, ...formats: Format[]): string {
  const view = editing(written)
  for (const format of formats) toggle(format)(view)
  return shown(view)
}

describe('a format put on the words chosen', () => {
  it.each<[Format, string, string]>([
    ['bold', 'a ‹đậm› c', 'a **‹đậm›** c'],
    ['italic', 'a ‹b› c', 'a *‹b›* c'],
    ['underline', 'a ‹b› c', 'a <u>‹b›</u> c'],
    ['strike', 'a ‹b› c', 'a ~~‹b›~~ c'],
    ['code', 'a ‹b› c', 'a `‹b›` c'],
  ])('is %s, and taken off by asking again', (format, before, marked) => {
    expect(after(before, format)).toBe(marked)
    expect(after(before, format, format)).toBe(before)
  })

  it('leaves the spaces around the words alone, which would undo it', () => {
    expect(after('a‹ b ›c', 'bold')).toBe('a‹ **b** ›c')
  })

  it('stands with others on the same words, each taken off alone', () => {
    expect(after('‹a›', 'bold', 'italic')).toBe('***‹a›***')
    expect(after('‹a›', 'bold', 'italic', 'bold')).toBe('*‹a›*')
    expect(after('‹a›', 'underline', 'bold', 'strike', 'underline')).toBe('**~~‹a›~~**')
  })

  it('is taken off however it was written, from a part of it or from its marks', () => {
    expect(after('__‹ab›__', 'bold')).toBe('‹ab›')
    expect(after('**a‹b›c**', 'bold')).toBe('a‹b›c')
    expect(after('x ‹**ab**› y', 'bold')).toBe('x ‹ab› y')
    expect(after('x *‹*ab**› y', 'bold')).toBe('x ‹ab› y')
  })

  it('joins what is bold already, inside or beside', () => {
    expect(after('‹a **b** c›', 'bold')).toBe('**‹a b c›**')
    expect(after('**a**‹b›', 'bold')).toBe('**a‹b›**')
    expect(after('a **b‹c** d›', 'bold')).toBe('a **b‹c d›**')
  })

  it('never cuts another format, a link or code in two', () => {
    expect(after('a ~~b‹c~~ d›', 'bold')).toBe('a **~~b‹c~~ d›**')
    expect(after('see [[My ‹note]] now›', 'bold')).toBe('see **[[My ‹note]] now›**')
    expect(after('see [[My ‹note›]]', 'bold')).toBe('see **[[My ‹note›]]**')
    expect(after('a `b‹c›` d', 'bold')).toBe('a **`b‹c›`** d')
    expect(after('[a](https://b‹.v›n) c', 'bold')).toBe('**[a](https://b‹.v›n)** c')
    expect(after('[a ‹b›](https://b.vn)', 'bold')).toBe('[a **‹b›**](https://b.vn)')
  })

  it('goes on each line apart, after the mark of a list, a quote or a title', () => {
    expect(after('‹- a\n- [ ] b\n\n> c\n1. d\n## e›', 'bold')).toBe(
      '‹- **a**\n- [ ] **b**\n\n> **c**\n1. **d**\n## **e›**',
    )
    expect(after('‹- **a**\n- b›', 'bold')).toBe('‹- **a**\n- **b›**')
  })

  it.each([
    '‹| a | b |\n| --- | --- |\n| 1 | 2 |›',
    '```js\n‹let a›\n```',
    '    ‹code›',
    'a\n\n‹---›',
    '‹   ›',
  ])('changes nothing in %j', (written) => {
    expect(after(written, 'bold')).toBe(written)
    expect(offeredIn(editing(written).state)).toBeNull()
  })

  it('skips the table and the code between the words', () => {
    expect(after('‹a\n\n| b |\n| --- |\n\n```\nc\n```\n\nd›', 'bold')).toBe(
      '**‹a**\n\n| b |\n| --- |\n\n```\nc\n```\n\n**d›**',
    )
  })

  it('writes code that holds backticks', () => {
    expect(after('‹a ` b›', 'code')).toBe('`` ‹a ` b› ``')
  })

  it('leaves outside the punctuation that would keep the marks from being read', () => {
    expect(after('‹foo:›bar', 'bold')).toBe('**‹foo**:›bar')
    expect(after('a ‹(b)›c', 'italic')).toBe('a *‹(b*)›c')
    expect(after('‹你好。›世界', 'bold')).toBe('**‹你好**。›世界')
    expect(after('‹你好。›世界', 'bold', 'bold')).toBe('‹你好。›世界')
    expect(after('‹foo:› bar', 'bold')).toBe('**‹foo:›** bar')
  })

  it.each([
    'a (b)c: d.e',
    '"x"y **b**c',
    'a*b ~~c~~d',
    '你好。世界！',
    '`a`b [[N]]c',
    '- a: b*',
    '<u>a</u>b <b>',
    'x _y_\\*',
  ])('is read wherever it is put in %j, changes no word, and comes off again', (line) => {
    const bare = (text: string) => text.replace(/<\/?u>|[*~`_ ]/g, '')
    const broken: string[] = []
    for (let from = 0; from < line.length; from += 1)
      for (let to = from + 1; to <= line.length; to += 1)
        for (const format of ['bold', 'italic', 'underline', 'strike'] as const) {
          const view = editing(`${line.slice(0, from)}‹${line.slice(from, to)}›${line.slice(to)}`)
          const wasOn = offeredIn(view.state)?.on.has(format)
          toggle(format)(view)
          const put = view.state.doc.toString()
          if (wasOn || put === line) continue
          toggle(format)(view)
          const taken = view.state.doc.toString()
          if (bare(put) !== bare(line) || taken.length >= put.length)
            broken.push(`${format} ${line} ${from}-${to}: ${put} -> ${taken}`)
        }
    expect(broken).toEqual([])
  })

  it('keeps every letter of emoji when code takes in other code', () => {
    expect(after('‹👩‍💻 `a` 👍🏽›', 'code')).toBe('`‹👩‍💻 a 👍🏽›`')
  })

  it('takes the word of the cursor, or waits for one', () => {
    expect(after('một h‹›ai', 'bold')).toBe('một **h‹›ai**')
    expect(after('một h‹›ai', 'bold', 'bold')).toBe('một h‹›ai')
    expect(after('a ‹› b', 'italic')).toBe('a *‹›* b')
    expect(after('```\n‹›\n```', 'bold')).toBe('```\n‹›\n```')
  })
})

describe('what is said of the words chosen', () => {
  it('is which formats are on all of them', () => {
    expect([...(offeredIn(editing('**a <u>‹b›</u>**').state)?.on ?? [])]).toEqual([
      'bold',
      'underline',
    ])
    expect(offeredIn(editing('‹**a** b›').state)?.on.size).toBe(0)
  })

  it('is whether they can be a link, and where they lead', () => {
    const offered = (written: string) => offeredIn(editing(written).state)
    expect(offered('‹a› b')).toMatchObject({ canLink: true, address: null })
    expect(offered('[x ‹a›](https://b.vn)')).toMatchObject({
      canLink: true,
      address: 'https://b.vn',
    })
    for (const written of [
      '‹a\nb›',
      '‹a [[b]]›',
      '‹a [b](https://c.vn) d›',
      '‹a [b›',
      '‹![[p.png]]›',
    ])
      expect(offered(written)).toMatchObject({ canLink: false })
  })
})

describe('a link on the words chosen', () => {
  const linked = (written: string, address: string) => {
    const view = editing(written)
    setLink(view, address)
    return view.state.doc.toString()
  }

  it('is written, changed with its title kept, and taken off', () => {
    expect(linked('see ‹a **b**› c', 'https://b.vn')).toBe('see [a **b**](https://b.vn) c')
    expect(linked('[a‹b›](https://b.vn "t")', 'https://c.vn')).toBe('[ab](https://c.vn "t")')
    expect(linked('x [a‹b›](https://b.vn) y', '')).toBe('x ab y')
  })

  it('is not written over another, nor without an address', () => {
    expect(linked('‹a [[b]]›', 'https://b.vn')).toBe('a [[b]]')
    expect(linked('‹a›', '')).toBe('a')
  })
})
