import { syntaxTree } from '@codemirror/language'
import type { Command } from '@codemirror/view'

import { linksOf } from './reading'

export const followAtCursor =
  (onNote: (target: string) => void): Command =>
  (view) => {
    const { head } = view.state.selection.main
    const link = linksOf(view.state.doc).find(({ from, to }) => from <= head && head <= to)
    if (!link || link.embeds) return false
    onNote(link.target)
    return true
  }

export const toggleTask: Command = (view) => {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const markers: number[] = []
  syntaxTree(view.state).iterate({
    from: line.from,
    to: line.to,
    enter: ({ name, from }) => {
      if (name === 'TaskMarker' && from >= line.from) markers.push(from)
    },
  })
  const [at] = markers
  if (at === undefined) return false
  const isDone = view.state.sliceDoc(at + 1, at + 2) !== ' '
  view.dispatch({ changes: { from: at + 1, to: at + 2, insert: isDone ? ' ' : 'x' } })
  return true
}
