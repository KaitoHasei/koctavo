import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { describe, expect, it } from 'vitest'

import { LINE_KINDS, type LineKind, lineKindIn, toggleLines } from './line-kinds'

function editing(written: string): EditorView {
  const from = written.indexOf('‹')
  return new EditorView({
    state: EditorState.create({
      doc: written.replace(/[‹›]/g, ''),
      selection: EditorSelection.range(from, written.indexOf('›') - 1),
      extensions: markdown({ base: markdownLanguage }),
    }),
  })
}

function after(written: string, ...kinds: LineKind[]): string {
  const view = editing(written)
  for (const kind of kinds) toggleLines(kind)(view)
  return view.state.doc.toString()
}

describe('the kind of the lines chosen', () => {
  it.each<[LineKind, string]>([
    ['heading1', '# một hai'],
    ['heading2', '## một hai'],
    ['heading3', '### một hai'],
    ['bullets', '- một hai'],
    ['numbers', '1. một hai'],
    ['tasks', '- [ ] một hai'],
  ])('becomes %s from a few words of a line, is said so, and is undone', (kind, made) => {
    const view = editing('một ‹hai›')
    toggleLines(kind)(view)
    expect(view.state.doc.toString()).toBe(made)
    expect(lineKindIn(view.state)).toBe(kind)
    const { from, to } = view.state.selection.main
    expect(view.state.sliceDoc(from, to)).toBe('hai')
    toggleLines(kind)(view)
    expect(view.state.doc.toString()).toBe('một hai')
    expect(lineKindIn(view.state)).toBeNull()
  })

  it('changes from any kind to any other, with nothing of the first left', () => {
    for (const one of LINE_KINDS)
      for (const other of LINE_KINDS)
        if (one !== other) expect(after('‹a›', one, other)).toBe(after('‹a›', other))
  })

  it('is given to each line, empty ones left out, and numbers go on', () => {
    expect(after('‹a\n\nb\nc›\nd', 'numbers')).toBe('1. a\n\n2. b\n3. c\nd')
    expect(after('1. a\n2. b\n‹c›', 'numbers')).toBe('1. a\n2. b\n3. c')
    expect(after('‹a\n›b', 'bullets')).toBe('- a\nb')
  })

  it('completes lines that have it in part, and keeps a task done', () => {
    expect(after('‹- [x] a\nb›', 'tasks')).toBe('- [x] a\n- [ ] b')
    expect(after('‹- a\n- [x] b›', 'bullets')).toBe('- a\n- b')
  })

  it('keeps what is under an item under it, chosen or not', () => {
    expect(after('‹- a\n  - b\n    - c\n- d›', 'numbers')).toBe('1. a\n   1. b\n      1. c\n2. d')
    expect(after('- ‹a›\n  - b\n\n  more\n- c', 'numbers')).toBe('1. a\n   - b\n\n   more\n- c')
  })

  it('is that of the item when words of its second line are chosen', () => {
    expect(after('- a\n  ‹more›', 'numbers')).toBe('1. a\n   more')
    expect(after('- a\n‹more›', 'bullets')).toBe('- a\n- more')
  })

  it('stays inside a quote, and takes the line under a title away', () => {
    expect(after('> ‹a\n> b›', 'bullets')).toBe('> - a\n> - b')
    expect(after('‹Title›\n===\n\nb', 'heading2')).toBe('## Title\n\nb')
    expect(after('‹Title›\n---', 'heading2')).toBe('Title')
  })

  it.each(['‹| a |\n| --- |\n| b |›', '```\n‹a›\n```', 'a\n\n‹---›'])(
    'changes nothing in %j',
    (written) => {
      for (const kind of LINE_KINDS) expect(after(written, kind)).toBe(written.replace(/[‹›]/g, ''))
    },
  )

  it('leaves a table and code between the lines as they are', () => {
    expect(after('‹a\n\n| b |\n| --- |\n\n```\n- c\n```\n\nd›', 'heading1')).toBe(
      '# a\n\n| b |\n| --- |\n\n```\n- c\n```\n\n# d',
    )
  })

  it('is put on an empty line where the cursor waits', () => {
    expect(after('a\n\n‹›', 'tasks')).toBe('a\n\n- [ ] ')
  })
})
