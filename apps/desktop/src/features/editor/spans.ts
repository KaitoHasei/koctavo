import { UNDERLINE } from '@app/core'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'

import { linksOf, underlinesOf } from './reading'

export type Format = 'bold' | 'italic' | 'underline' | 'strike' | 'code'

export interface Stretch {
  readonly from: number
  readonly to: number
}

export interface Span extends Stretch {
  readonly kind: Format | 'link' | 'solid'
  readonly openTo: number
  readonly closeFrom: number
  readonly address?: Stretch
}

const FORMATS: Partial<Record<string, readonly [Format, string]>> = {
  StrongEmphasis: ['bold', 'EmphasisMark'],
  Emphasis: ['italic', 'EmphasisMark'],
  Strikethrough: ['strike', 'StrikethroughMark'],
  InlineCode: ['code', 'CodeMark'],
}
const SOLID = new Set(['Image', 'Autolink', 'URL'])
const NOT_WORDS = new Set([
  'Table',
  'FencedCode',
  'CodeBlock',
  'HTMLBlock',
  'CommentBlock',
  'ProcessingInstructionBlock',
  'HorizontalRule',
  'LinkReference',
])
const PREFIX = /^(?:\s*>)*\s*(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?)*(?:#{1,6}(?:\s+|$))?/
const TIME_TO_READ = 100

export const overlaps = (one: Stretch, other: Stretch) => one.from < other.to && other.from < one.to

export const holds = (outer: Stretch, inner: Stretch) =>
  outer.from <= inner.from && inner.to <= outer.to

const joined = (one: Stretch, other: Stretch): Stretch => ({
  from: Math.min(one.from, other.from),
  to: Math.max(one.to, other.to),
})

const treeOf = (state: EditorState, upTo: number) =>
  ensureSyntaxTree(state, upTo, TIME_TO_READ) ?? syntaxTree(state)

export function spansIn(state: EditorState, { from, to }: Stretch): Span[] {
  const spans: Span[] = []
  treeOf(state, to).iterate({
    from,
    to,
    enter: ({ name, from: start, to: end, node }) => {
      const [kind, mark = ''] = FORMATS[name] ?? []
      const solid = { kind: 'solid', from: start, to: end, openTo: start, closeFrom: end } as const
      if (kind) {
        const marks = node.getChildren(mark)
        const [open, close] = [marks[0], marks.at(-1)]
        if (open && close)
          spans.push({ kind, from: start, to: end, openTo: open.to, closeFrom: close.from })
      }
      if (SOLID.has(name)) spans.push(solid)
      if (name !== 'Link') return true
      const [open, close] = node.getChildren('LinkMark')
      const address = node.getChild('URL')
      if (!open || !close || !address) return false
      spans.push({
        kind: 'link',
        from: start,
        to: end,
        openTo: open.to,
        closeFrom: close.from,
        address: { from: address.from, to: address.to },
      })
      return true
    },
  })
  const links = spans.filter(({ kind }) => kind === 'link')
  return [
    ...spans.filter((span) => !links.some(({ address }) => address && holds(address, span))),
    ...linksOf(state.doc).map((link) => ({
      kind: 'solid' as const,
      from: link.from,
      to: link.to,
      openTo: link.from,
      closeFrom: link.to,
    })),
    ...underlinesOf(state.doc).map((one) => ({
      kind: 'underline' as const,
      ...one,
      openTo: one.from + UNDERLINE.open.length,
      closeFrom: one.to - UNDERLINE.close.length,
    })),
  ].filter((span) => overlaps(span, { from: from - 1, to: to + 1 }))
}

export function lineRoleAt(state: EditorState, at: number): 'words' | 'title rule' | 'other' {
  const inner = treeOf(state, at).resolveInner(at, -1)
  const isRule = inner.name === 'HeaderMark' && inner.parent?.name.startsWith('Setext') === true
  if (isRule) return 'title rule'
  for (let node = inner; node.parent; node = node.parent)
    if (NOT_WORDS.has(node.name)) return 'other'
  return 'words'
}

export function takesWords(state: EditorState, at: number): boolean {
  for (let node = treeOf(state, at).resolveInner(at, -1); node.parent; node = node.parent)
    if (NOT_WORDS.has(node.name) || node.name === 'InlineCode') return false
  return true
}

export function wordsIn(state: EditorState, chosen: readonly Stretch[]): Stretch[] {
  const pieces: Stretch[] = []
  for (const { from, to } of chosen) {
    const barred: Stretch[] = []
    treeOf(state, to).iterate({
      from,
      to,
      enter: ({ name, from: start, to: end }) => {
        const isRuleUnderTitle = name === 'HeaderMark' && state.doc.lineAt(start).to === end
        if (NOT_WORDS.has(name) || isRuleUnderTitle) barred.push({ from: start, to: end })
      },
    })
    for (let at = from; at <= to;) {
      const line = state.doc.lineAt(at)
      at = line.to + 1
      const prefix = PREFIX.exec(line.text)?.[0].length ?? 0
      const start = Math.max(from, line.from + prefix)
      const words = state.sliceDoc(start, Math.max(start, Math.min(to, line.to)))
      const piece = {
        from: start + words.length - words.trimStart().length,
        to: start + words.trimEnd().length,
      }
      if (piece.from < piece.to && !barred.some((one) => overlaps(one, piece))) pieces.push(piece)
    }
  }
  return pieces
}

export function whole(piece: Stretch, spans: readonly Span[]): Stretch {
  const cut = spans.find((span) => {
    if (!overlaps(span, piece) || holds(piece, span)) return false
    const isInside = holds({ from: span.openTo, to: span.closeFrom }, piece)
    return !isInside || span.kind === 'code' || span.kind === 'solid'
  })
  return cut ? whole(joined(piece, cut), spans) : piece
}

export function withTouching(piece: Stretch, spans: readonly Span[]): Stretch {
  const beside = spans.find(
    (span) => !holds(piece, span) && (span.to === piece.from || span.from === piece.to),
  )
  return beside ? withTouching(joined(piece, beside), spans) : piece
}

export function apart(pieces: readonly Stretch[]): Stretch[] {
  const separate: Stretch[] = []
  for (const piece of [...pieces].sort((a, b) => a.from - b.from)) {
    const last = separate.at(-1)
    if (last && piece.from < last.to) separate[separate.length - 1] = joined(last, piece)
    else separate.push(piece)
  }
  return separate
}
