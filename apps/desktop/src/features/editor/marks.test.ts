import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { expect, it, vi } from 'vitest'

import { fakeSurroundings } from './fake-surroundings'
import { livePreview } from './live-preview'
import { decorate } from './marks'
import { TaskWidget } from './widgets'

const around = fakeSurroundings({ copy: vi.fn() })

function shown(doc: string, cursor: number | null = null): string {
  const state = EditorState.create({
    doc,
    selection: { anchor: cursor ?? 0 },
    extensions: markdown({ base: markdownLanguage, codeLanguages: () => markdownLanguage }),
  })
  ensureSyntaxTree(state, doc.length, 1000)
  let text = ''
  let read = 0
  const visible = [{ from: 0, to: doc.length }]
  decorate(state, visible, cursor !== null, around).between(0, doc.length, (from, to, mark) => {
    const isReplaced = !('class' in mark.spec) && from < to
    if (!isReplaced || from < read) return
    text += doc.slice(read, from) + ('widget' in mark.spec ? '□' : '')
    read = to
  })
  return text + doc.slice(read)
}

it.each([
  ['## Title', 'Title'],
  ['a **b** _c_ ~~d~~ `e`', 'a b c d e'],
  ['[a](https://b.vn)', 'a'],
  ['<u>a **b**</u> `<u>c</u>`', 'a b <u>c</u>'],
  ['[[Note]] [[Note|word]] [[Note#Part]]', 'Note word Note#Part'],
  ['**[[Note]]**', 'Note'],
  ['> quote', 'quote'],
  ['- [x] done', '□ done'],
  ['- one\n  - two\n1. three', '□ one\n  □ two\n1. three'],
  ['see ![[a.png]]', 'see □'],
])('hides the marks of %j', (doc, seen) => {
  expect(shown(doc)).toBe(seen)
})

it.each(['`[[no]]`', '```\n# no\n[[no]]\n```', '#tag', '[a]', '![[Note]]'.slice(1)])(
  'shows %j again as it is written when the cursor is in it',
  (doc) => {
    expect(shown(doc, Math.min(4, doc.length))).toBe(doc)
  },
)

it('leaves code as it is written', () => {
  expect(shown('```\n# no\n**no** [[no]]\n```')).toBe('□\n# no\n**no** [[no]]\n')
})

it('leaves markdown inside a block of code as it is written, colored or not', () => {
  const inside = '**no** _no_\n- [x] no\n> no'
  expect(shown(`\`\`\`md\n${inside}\n\`\`\``)).toBe(`□\n${inside}\n`)
})

it('shows the marks only of what the cursor touches', () => {
  expect(shown('**a** b **c**', 1)).toBe('**a** b c')
})

it.each(['[a](https://b.vn\n"t")', '- one\n\n  [ ] two', '- \n  [x] a', '**a\nb** `c\nd`'])(
  'opens and edits a mark that runs over a line: %j',
  (doc) => {
    const view = new EditorView({
      doc,
      extensions: [markdown({ base: markdownLanguage }), livePreview(around)],
    })
    ensureSyntaxTree(view.state, doc.length, 1000)
    view.dispatch({ changes: { from: 0, insert: 'before ' } })
    view.dispatch({ changes: { from: 0, to: 7 } })
    expect(view.state.doc.toString()).toBe(doc)
    expect(view.dom.isConnected || view.contentDOM.textContent !== '').toBe(true)
    view.destroy()
  },
)

function viewOf(doc: string): EditorView {
  const view = new EditorView({
    doc,
    extensions: [markdown({ base: markdownLanguage }), livePreview(around)],
  })
  ensureSyntaxTree(view.state, doc.length, 1000)
  view.dispatch({ selection: { anchor: 0 } })
  return view
}

it('heads a block of code with its language, and copies what is in it', () => {
  const view = viewOf('a\n\n```js\nconst a = 1\n\nb()\n```\n')
  const head = view.dom.querySelector('.cm-code-head')
  expect(head?.textContent).toBe('jsCopy')
  const button = head?.querySelector('button')
  button?.click()
  expect(around.copy).toHaveBeenCalledWith('const a = 1\n\nb()')
  expect(button?.textContent).toBe('Copied')
  expect(view.dom.querySelectorAll('.cm-code-line')).toHaveLength(5)
  view.destroy()
})

it('gives the spaces before an item no width, except in code', () => {
  const view = viewOf('text\n- one\n  - two\n    more\n> - a\n>   - b\n\n- c\n  ```\n    d\n  ```')
  const spaces = [...view.dom.querySelectorAll('.cm-list-space')].map(
    ({ textContent }) => textContent,
  )
  expect(spaces).toEqual(['  ', '    ', '  '])
  const more = [...view.dom.querySelectorAll('.cm-list-more')].map(({ textContent }) => textContent)
  expect(more[0]).toBe('    more')
  view.destroy()
})

it('sets each level of a list further in, and nothing else', () => {
  const view = viewOf('text\n- one\n  - two\n    more\n- [ ] three\n\ntext')
  const depths = [...view.dom.querySelectorAll<HTMLElement>('.cm-line')].map((line) =>
    line.style.getPropertyValue('--depth'),
  )
  expect(depths).toEqual(['', '1', '2', '2', '1', '', ''])
  view.destroy()
})

it('sets a line under an item in only when it is written further in, or is code of the item', () => {
  const view = viewOf(
    '- one\n![[x.png]]\n/\n\n- two\n  ![[x.png]]\n  in\n> - three\n> out\n\n- c\n  ```\n  d\n\n  e\n  ```',
  )
  const depths = [...view.dom.querySelectorAll<HTMLElement>('.cm-line')].map((line) =>
    line.style.getPropertyValue('--depth'),
  )
  const lists = ['1', '', '', '', '1', '1', '1']
  expect(depths).toEqual([...lists, '1', '', '', '1', '1', '1', '1', '1', '1'])
  view.destroy()
})

it('draws a task again when its words change language, and not otherwise', () => {
  expect(new TaskWidget(true, 'Xong').eq(new TaskWidget(true, 'Done'))).toBe(false)
  expect(new TaskWidget(true, 'Xong').eq(new TaskWidget(true, 'Xong'))).toBe(true)
})

it('reads the whole note once, however far it is scrolled', () => {
  const doc = '[[a]] <u>b</u>\n'.repeat(50)
  const state = EditorState.create({ doc, extensions: markdown({ base: markdownLanguage }) })
  const read = vi.spyOn(state.doc, 'toString')
  const marksIn = (from: number, to: number) => decorate(state, [{ from, to }], false, around).size
  expect(marksIn(0, 14)).toBe(marksIn(150, 164))
  expect(marksIn(300, 314)).toBeGreaterThan(0)
  expect(read.mock.calls.length).toBeLessThanOrEqual(1)
})

it('reads the links of a note again once its words change', () => {
  const before = EditorState.create({ doc: '[[a]]' })
  const seen = (state: EditorState) =>
    decorate(state, [{ from: 0, to: state.doc.length }], false, around).size
  const { state } = before.update({ changes: { from: 5, insert: ' [[b]]' } })
  expect(seen(state)).toBe(2 * seen(before))
})

it('looks only at the lines seen of a long block of code', () => {
  const doc = `\`\`\`\n${'const a = 1\n'.repeat(5000)}\`\`\``
  const state = EditorState.create({ doc, extensions: markdown({ base: markdownLanguage }) })
  ensureSyntaxTree(state, doc.length, 1000)
  const lookedAt = vi.spyOn(state.doc, 'lineAt')
  const seen = decorate(state, [{ from: 12004, to: 12039 }], false, around)
  expect(seen.size).toBeGreaterThan(0)
  expect(lookedAt.mock.calls.length).toBeLessThan(100)
})
