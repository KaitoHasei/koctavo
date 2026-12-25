import { isLinkable, matches, titleOf } from '@app/core'
import { type Completion, type CompletionSource, snippet } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import type { EditorState } from '@codemirror/state'
import type { ComponentType } from 'react'

import type { WithIcon } from './option-icon'

const MOST_OFFERED = 50

export interface Block {
  readonly icon: ComponentType
  readonly label: string
  readonly template: string
  readonly standsAlone?: boolean
}

type Insert = ReturnType<typeof snippet>

const onItsOwn =
  (insert: Insert): Insert =>
  (editor, completion, from, to) => {
    const { state } = editor
    const { doc } = state
    const line = doc.lineAt(from)
    const isUnderWords = line.number > 1 && doc.line(line.number - 1).text.trim() !== ''
    const gap = isUnderWords ? '\n' : ''
    editor.dispatch(state.update({ changes: { from: line.from, to: from, insert: gap } }))
    const moved = line.from + gap.length - from
    insert(editor, completion, from + moved, to + moved)
  }

export const blockSource =
  (blocks: readonly Block[]): CompletionSource =>
  (context) => {
    const typed = context.matchBefore(/^\s*\/[^/]*$/)
    if (!typed) return null
    const from = typed.from + typed.text.indexOf('/')
    const query = typed.text.slice(typed.text.indexOf('/') + 1)
    const options = blocks
      .filter(({ label }) => matches(label, query))
      .map(({ icon, label, template, standsAlone }): WithIcon => {
        const insert = snippet(template)
        return { icon, label, apply: standsAlone ? onItsOwn(insert) : insert }
      })
    return options.length === 0 ? null : { from, options, filter: false }
  }

export const linkSource =
  (notes: () => readonly string[], textFor: (path: string) => string): CompletionSource =>
  (context) => {
    const typed = context.matchBefore(/\[\[[^[\]|#\n]*$/)
    if (!typed) return null
    const from = typed.from + 2
    const query = typed.text.slice(2)
    const options = notes()
      .filter((path) => matches(titleOf(path), query) && isLinkable(textFor(path)))
      .sort((a, b) => titleOf(a).length - titleOf(b).length || a.localeCompare(b))
      .slice(0, MOST_OFFERED)
      .map((path): Completion => {
        const text = textFor(path)
        return {
          label: titleOf(path),
          ...(text === titleOf(path) ? {} : { detail: path }),
          apply: (view, _option, start, end) => {
            const isClosed = view.state.sliceDoc(end, end + 2) === ']]'
            const insert = `${text}]]`
            view.dispatch({
              changes: { from: start, to: isClosed ? end + 2 : end, insert },
              selection: { anchor: start + insert.length },
            })
          },
        }
      })
    return { from, options, filter: false }
  }

const USUAL = [
  'python',
  'js',
  'ts',
  'json',
  'html',
  'css',
  'sql',
  'bash',
  'java',
  'cpp',
  'go',
  'rust',
]
const NAMED = languages.map(({ name, alias }) => {
  const names = [...alias, name.toLowerCase()].filter((one) => !/\s/.test(one))
  const written = USUAL.find((one) => names.includes(one)) ?? names[0] ?? name.toLowerCase()
  return { name, names, written }
})
const rank = (written: string) => {
  const at = USUAL.indexOf(written)
  return at === -1 ? USUAL.length : at
}

const A_FENCE = /^\s*(?:`{3,}|~{3,})/

function isClosedBelow(state: EditorState, line: number): boolean {
  if (line === state.doc.lines) return false
  let fences = 0
  for (const text of state.doc.iterLines(line + 1)) if (A_FENCE.test(text)) fences += 1
  return fences % 2 === 1
}

export const languageSource =
  (plain: string): CompletionSource =>
  (context) => {
    const { state, pos } = context
    const typed = context.matchBefore(/^\s*(?:`{3,}|~{3,})[^\s`]*$/)
    if (!typed) return null
    const line = state.doc.lineAt(pos)
    if (pos !== line.to) return null
    const fence = /[`~]{3,}/.exec(typed.text)?.[0] ?? ''
    const indent = typed.text.indexOf(fence)
    let block = syntaxTree(state).resolveInner(line.from + indent, 1)
    while (block.parent && block.name !== 'FencedCode') block = block.parent
    if (block.name === 'FencedCode' && block.from < line.from) return null
    const asTyped = typed.text.slice(indent + fence.length)
    const query = asTyped.toLowerCase()
    const known = NAMED.find(({ names }) => names.includes(query))
    const others = NAMED.filter((one) =>
      query === ''
        ? USUAL.includes(one.written)
        : one !== known && one.names.some((name) => name.startsWith(query)),
    ).toSorted((a, b) => rank(a.written) - rank(b.written) || a.name.localeCompare(b.name))
    const first = { name: known?.name ?? (asTyped || plain), written: asTyped }
    const isClosed = isClosedBelow(state, line.number)
    const margin = ' '.repeat(indent)
    const options = [first, ...others].map(({ name, written }): Completion => ({
      label: name,
      apply: (view, _option, from, to) => {
        const end = isClosed ? '' : `\n${margin}\n${margin}${fence}`
        view.dispatch({
          changes: { from, to, insert: written + end },
          selection: { anchor: from + written.length + (isClosed ? 0 : 1 + indent) },
        })
      },
    }))
    return { from: pos - query.length, options, filter: false }
  }
