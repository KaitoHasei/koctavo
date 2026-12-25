import { CompletionContext } from '@codemirror/autocomplete'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { expect, it } from 'vitest'

import { languageSource, linkSource } from './completions'

it('offers only the notes a link can name, by the words it would write', async () => {
  const texts: Record<string, string> = { 'x.md': '/x', 'C#/x.md': 'C#/x', 'a|x.md': 'a|x' }
  const source = linkSource(
    () => Object.keys(texts),
    (path) => texts[path] ?? '',
  )
  const state = EditorState.create({ doc: '[[x' })
  const offered = await source(new CompletionContext(state, 3, false))
  expect(offered?.options.map(({ detail }) => detail)).toEqual(['x.md'])
})

async function languagesAt(doc: string, at = doc.length) {
  const state = EditorState.create({ doc, extensions: markdown({ base: markdownLanguage }) })
  ensureSyntaxTree(state, doc.length, 1000)
  const offered = await languageSource('Plain')(new CompletionContext(state, at, false))
  return { state, offered }
}

const labels = async (doc: string) =>
  (await languagesAt(doc)).offered?.options.map(({ label }) => label)

async function pickFirst(doc: string, at = doc.length) {
  const { state, offered } = await languagesAt(doc, at)
  const view = new EditorView({ state })
  const option = offered?.options[0]
  if (typeof option?.apply !== 'function') throw new Error('nothing offered')
  option.apply(view, option, offered?.from ?? 0, at)
  return [view.state.doc.toString(), view.state.selection.main.head]
}

it('offers a plain block first after a fence, then the usual languages', async () => {
  expect((await labels('```'))?.slice(0, 3)).toEqual(['Plain', 'Python', 'JavaScript'])
})

it('offers what is typed first, named when it is a language, then those that begin so', async () => {
  expect(await labels('```ru')).toEqual(['ru', 'Rust', 'Ruby'])
  expect((await labels('```java'))?.slice(0, 2)).toEqual(['Java', 'JavaScript'])
  expect((await labels('```java'))?.filter((label) => label === 'Java')).toHaveLength(1)
  expect((await labels('```c'))?.[0]).toBe('C')
  expect((await labels('```r'))?.[0]).toBe('R')
  expect((await labels('```text'))?.[0]).toBe('text')
})

it.each(['', 'java', 'c', 'r', 'text', 'py', 'JS'])(
  'keeps the language as it is typed when the first is taken: %j',
  async (typed) => {
    const fence = `\`\`\`${typed}`
    expect(await pickFirst(fence)).toEqual([`${fence}\n\n\`\`\``, fence.length + 1])
  },
)

it('offers none where a block ends, nor inside one', async () => {
  expect((await languagesAt('```js\na\n```')).offered).toBeNull()
  expect((await languagesAt('text ```')).offered).toBeNull()
})

it('closes the block it names, unless it is closed already', async () => {
  expect(await pickFirst('```py\na\n```', 5)).toEqual(['```py\na\n```', 5])
  for (const below of ['\n\n```js\nb\n```', '\n\n```\nb\n```'])
    expect(await pickFirst(`\`\`\`py${below}`, 5)).toEqual([`\`\`\`py\n\n\`\`\`${below}`, 6])
})
