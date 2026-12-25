import { UNDERLINE } from '@app/core'
import {
  type ChangeSet,
  type ChangeSpec,
  EditorSelection,
  type EditorState,
} from '@codemirror/state'
import type { Command, EditorView } from '@codemirror/view'

import {
  apart,
  type Format,
  holds,
  overlaps,
  type Span,
  spansIn,
  type Stretch,
  takesWords,
  whole,
  withTouching,
  wordsIn,
} from './spans'

const MARKS: Record<Exclude<Format, 'code'>, readonly [string, string]> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  underline: [UNDERLINE.open, UNDERLINE.close],
  strike: ['~~', '~~'],
}

const PUNCTUATION = /[\p{P}\p{S}]/u

const spread = (pieces: readonly Stretch[]): Stretch => ({
  from: pieces[0]?.from ?? 0,
  to: pieces.at(-1)?.to ?? 0,
})

interface Chosen {
  readonly pieces: readonly Stretch[]
  readonly spans: readonly Span[]
}

function chosenIn(state: EditorState): Chosen {
  const ranges = state.selection.ranges.flatMap(({ empty, from, to, head }) =>
    empty ? (state.wordAt(head) ?? []) : { from, to },
  )
  const words = wordsIn(state, ranges)
  if (words.length === 0) return { pieces: [], spans: [] }
  const spans = spansIn(state, spread(apart(words)))
  return { pieces: apart(words.map((piece) => whole(piece, spans))), spans }
}

function core(state: EditorState, { from, to }: Stretch): Stretch {
  const isPunctuation = (at: number) => PUNCTUATION.test(state.sliceDoc(at, at + 1))
  let [start, end] = [from, to]
  while (start < end && (isPunctuation(start) || state.sliceDoc(start, start + 1) === ' '))
    start += 1
  while (start < end && (isPunctuation(end - 1) || state.sliceDoc(end - 1, end) === ' ')) end -= 1
  return start < end ? { from: start, to: end } : { from, to }
}

function marking(state: EditorState, format: Format, spans: readonly Span[], piece: Stretch) {
  const same = spans.filter(({ kind }) => kind === format)
  const words = core(state, piece)
  return (
    same.find((span) => holds(span, piece)) ??
    (format in MARKS ? same.find((span) => holds(span, words)) : undefined)
  )
}

const unmark = ({ from, to, openTo, closeFrom }: Span): Stretch[] => [
  { from, to: openTo },
  { from: closeFrom, to },
]

function marksFor(format: Format, words: string): readonly [string, string] {
  if (format !== 'code') return MARKS[format]
  const longest = Math.max(0, ...[...words.matchAll(/`+/g)].map(([run]) => run.length))
  const fence = '`'.repeat(longest + 1)
  return longest === 0 ? [fence, fence] : [`${fence} `, ` ${fence}`]
}

function mark(state: EditorState, format: Format, chosen: Chosen, piece: Stretch): ChangeSpec[] {
  const same = chosen.spans.filter(({ kind }) => kind === format)
  const stretch = withTouching(piece, same)
  const inside = same.filter((span) => holds(stretch, span))
  const marks = inside.flatMap(unmark)
  const words = state
    .changes(marks)
    .apply(state.doc)
    .sliceString(stretch.from, stretch.to - marks.reduce((sum, { from, to }) => sum + to - from, 0))
  const [open, close] = marksFor(format, words)
  return [...marks, { from: stretch.from, insert: open }, { from: stretch.to, insert: close }]
}

const WORDS = /[^\s\p{P}\p{S}]/u

function readable(state: EditorState, piece: Stretch, spans: readonly Span[]): Stretch | null {
  let { from, to } = piece
  const isOne = (kind: RegExp, start: number, end: number) => kind.test(state.sliceDoc(start, end))
  if (from > 0 && isOne(WORDS, from - 1, from))
    while (from < to && isOne(PUNCTUATION, from, from + 1)) from += 1
  if (to < state.doc.length && isOne(WORDS, to, to + 1))
    while (from < to && isOne(PUNCTUATION, to - 1, to)) to -= 1
  const [left] = wordsIn(state, [{ from, to }])
  if (!left) return null
  const kept = whole(left, spans)
  return holds(piece, kept) ? kept : null
}

function changesPutting(state: EditorState, format: Format, chosen: Chosen): ChangeSet {
  const isAlwaysRead = format === 'code' || format === 'underline'
  const wanted = chosen.pieces
    .filter((piece) => !marking(state, format, chosen.spans, piece))
    .flatMap((piece) => (isAlwaysRead ? piece : (readable(state, piece, chosen.spans) ?? [])))
  const changesFor = (pieces: readonly Stretch[]) =>
    state.changes(pieces.flatMap((piece) => mark(state, format, chosen, piece)))
  const changes = changesFor(wanted)
  const after = state.update({ changes }).state
  const mapped = ({ from, to }: Stretch) => ({
    from: changes.mapPos(from, 1),
    to: changes.mapPos(to, -1),
  })
  const spans = wanted.length === 0 ? [] : spansIn(after, spread(wanted.map(mapped)))
  const isRead = (piece: Stretch) => marking(after, format, spans, mapped(piece)) !== undefined
  return wanted.every(isRead) ? changes : changesFor(wanted.filter(isRead))
}

export const toggle =
  (format: Format): Command =>
  (view) => {
    const { state } = view
    const chosen = chosenIn(state)
    const { pieces } = chosen
    if (pieces.length === 0) {
      const { empty, head } = state.selection.main
      if (!empty || !takesWords(state, head)) return true
      const [open, close] = marksFor(format, '')
      view.dispatch({
        changes: { from: head, insert: open + close },
        selection: { anchor: head + open.length },
        userEvent: 'input.format',
      })
      return true
    }
    const marked = pieces.map((piece) => marking(state, format, chosen.spans, piece))
    const changes = marked.every((span) => span !== undefined)
      ? state.changes([...new Set(marked)].flatMap(unmark))
      : changesPutting(state, format, chosen)
    if (changes.empty) return true
    view.dispatch({
      changes,
      selection: EditorSelection.create(
        state.selection.ranges.map(({ anchor, head, empty }) => {
          if (empty) return EditorSelection.cursor(changes.mapPos(head, 1))
          const isForward = anchor < head
          return EditorSelection.range(
            changes.mapPos(anchor, isForward ? 1 : -1),
            changes.mapPos(head, isForward ? -1 : 1),
          )
        }),
        state.selection.mainIndex,
      ),
      userEvent: 'input.format',
    })
    return true
  }

export interface Offered {
  readonly on: ReadonlySet<Format>
  readonly address: string | null
  readonly canLink: boolean
}

const linkHolding = ({ pieces, spans }: Chosen) => {
  const [piece] = pieces
  if (!piece || pieces.length > 1) return undefined
  return spans.find((span) => span.kind === 'link' && holds(span, piece))
}

function canBeLinked(state: EditorState, { pieces, spans }: Chosen): boolean {
  const [piece] = pieces
  if (!piece || pieces.length > 1) return false
  const holdsLink = spans.some(
    (span) => (span.kind === 'link' || span.kind === 'solid') && overlaps(span, piece),
  )
  return !holdsLink && !/[[\]]/.test(state.sliceDoc(piece.from, piece.to))
}

export function offeredIn(state: EditorState): Offered | null {
  const chosen = chosenIn(state)
  const { pieces } = chosen
  if (pieces.length === 0) return null
  const link = linkHolding(chosen)
  const all: readonly Format[] = ['bold', 'italic', 'underline', 'strike', 'code']
  return {
    on: new Set(
      all.filter((one) => pieces.every((piece) => marking(state, one, chosen.spans, piece))),
    ),
    address: link?.address ? state.sliceDoc(link.address.from, link.address.to) : null,
    canLink: link !== undefined || canBeLinked(state, chosen),
  }
}

export const hasWordsChosen = (state: EditorState) =>
  wordsIn(
    state,
    state.selection.ranges.filter(({ empty }) => !empty),
  ).length > 0

export function wordsToLink(state: EditorState): Stretch | null {
  const chosen = chosenIn(state)
  const link = linkHolding(chosen)
  if (link) return { from: link.openTo, to: link.closeFrom }
  return canBeLinked(state, chosen) ? (chosen.pieces[0] ?? null) : null
}

export function setLink(view: EditorView, address: string): void {
  const { state } = view
  const chosen = chosenIn(state)
  const link = linkHolding(chosen)
  const [piece] = chosen.pieces
  const changesFor = (): ChangeSpec => {
    if (link?.address) return address === '' ? unmark(link) : { ...link.address, insert: address }
    if (!piece || address === '' || !canBeLinked(state, chosen)) return []
    return [
      { from: piece.from, insert: '[' },
      { from: piece.to, insert: `](${address})` },
    ]
  }
  const changes = state.changes(changesFor())
  view.dispatch({
    changes,
    selection: { anchor: changes.mapPos(state.selection.main.to, address === '' ? -1 : 1) },
    userEvent: 'input.format',
  })
}
