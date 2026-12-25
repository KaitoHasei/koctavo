import { syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { Decoration, type DecorationSet } from '@codemirror/view'
import { isPicture, UNDERLINE } from '@app/core'

import { linksOf, underlinesOf } from './reading'
import type { Surroundings } from './surroundings'
import { BulletWidget, CodeHeadWidget, PictureWidget, TaskWidget } from './widgets'

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolve']>

interface Range {
  readonly from: number
  readonly to: number
}

const HEADING = /^ATXHeading([1-6])$/
const HIDDEN_INSIDE: Record<string, readonly string[]> = {
  EmphasisMark: ['Emphasis', 'StrongEmphasis'],
  StrikethroughMark: ['Strikethrough'],
  CodeMark: ['InlineCode'],
}
const INLINE: Record<string, string> = {
  Emphasis: 'cm-soft',
  StrongEmphasis: 'cm-strong',
  Strikethrough: 'cm-struck',
  InlineCode: 'cm-code',
}
const BLOCKS: Record<string, string> = {
  Table: 'cm-table-line',
  Blockquote: 'cm-quote-line',
}

const hidden = Decoration.replace({})
const bullet = new BulletWidget()
const noWidth = Decoration.mark({ class: 'cm-list-space' })

export function decorate(
  state: EditorState,
  visible: readonly Range[],
  isFocused: boolean,
  around: Surroundings,
): DecorationSet {
  const { doc, selection } = state
  const made: ReturnType<Decoration['range']>[] = []
  const isTouched = ({ from, to }: Range) =>
    isFocused && selection.ranges.some((range) => range.from <= to && range.to >= from)
  const hide = (from: number, to: number) => {
    if (from < to && to <= doc.lineAt(from).to) made.push(hidden.range(from, to))
  }
  const linesOf = ({ from, to }: Range) => {
    const starts: number[] = []
    for (let at = from; at <= to; at = doc.lineAt(at).to + 1) starts.push(doc.lineAt(at).from)
    return starts
  }
  const eachLine = ({ from, to }: Range, className: string) => {
    for (const at of linesOf({ from, to }))
      made.push(Decoration.line({ class: className }).range(at))
  }

  const depths = new Map<number, number>()
  const begun = new Set<number>()
  const codeLines = new Set<number>()
  const codeBlock = (node: SyntaxNode, part: Range) => {
    const first = doc.lineAt(node.from)
    const last = doc.lineAt(node.to)
    eachLine(
      { from: Math.max(first.from, part.from), to: Math.min(last.to, part.to) },
      'cm-code-line',
    )
    made.push(Decoration.line({ class: 'cm-code-first' }).range(first.from))
    made.push(Decoration.line({ class: 'cm-code-last' }).range(last.from))
    if (isTouched({ from: first.from, to: last.to })) return
    const info = node.getChild('CodeInfo')
    const language = info ? doc.sliceString(info.from, info.to) : ''
    const code = node
      .getChildren('CodeText')
      .map(({ from, to }) => doc.sliceString(from, to))
      .join('')
    const widget = new CodeHeadWidget(language, code, around)
    made.push(Decoration.replace({ widget }).range(node.from, first.to))
    const close = node.getChildren('CodeMark')[1]
    if (close) hide(close.from, last.to)
  }

  for (const part of visible) {
    syntaxTree(state).iterate({
      from: part.from,
      to: part.to,
      enter: (node) => {
        const { name, from, to } = node
        if (name === 'FencedCode') codeBlock(node.node, part)
        if (name === 'FencedCode' || name === 'CodeBlock')
          for (const at of linesOf({ from: Math.max(from, part.from), to: Math.min(to, part.to) }))
            codeLines.add(at)
        if (name === 'ListItem') {
          let depth = 1
          for (let above = node.node.parent; above; above = above.parent)
            if (above.name === 'ListItem') depth += 1
          for (const at of linesOf({ from: Math.max(from, part.from), to: Math.min(to, part.to) }))
            depths.set(at, depth)
          begun.add(doc.lineAt(from).from)
        }
        if (
          name === 'ListMark' &&
          to - from === 1 &&
          !node.node.parent?.getChild('Task') &&
          !isTouched({ from, to })
        )
          made.push(Decoration.replace({ widget: bullet }).range(from, to))
        const heading = HEADING.exec(name)?.[1]
        if (heading) {
          const line = doc.lineAt(from)
          made.push(Decoration.line({ class: `cm-heading cm-heading-${heading}` }).range(line.from))
          const mark = /^ {0,3}#{1,6}[ \t]+/.exec(line.text)?.[0].length ?? 0
          if (!isTouched(line)) hide(line.from, line.from + mark)
        }
        const inline = INLINE[name]
        if (inline) made.push(Decoration.mark({ class: inline }).range(from, to))
        const block = BLOCKS[name]
        if (block) eachLine({ from: Math.max(from, part.from), to: Math.min(to, part.to) }, block)
        const parent = node.node.parent
        if (parent && HIDDEN_INSIDE[name]?.includes(parent.name) && !isTouched(parent))
          hide(from, to)
        if (name === 'QuoteMark' && !isTouched(doc.lineAt(from)))
          hide(from, doc.sliceString(to, to + 1) === ' ' ? to + 1 : to)
        if (name === 'TaskMarker' && !isTouched({ from, to: to - 1 })) {
          const mark = parent?.parent?.getChild('ListMark')
          if (mark && mark.to < from) hide(mark.from, from)
          const isDone = doc.sliceString(from, to).toLowerCase() === '[x]'
          const widget = new TaskWidget(isDone, around.labels.task)
          made.push(Decoration.replace({ widget }).range(from, to))
          if (isDone && to + 1 < doc.lineAt(to).to)
            made.push(Decoration.mark({ class: 'cm-done' }).range(to + 1, doc.lineAt(to).to))
        }
        if (name === 'Link') {
          const url = node.node.getChild('URL')
          const [, close] = node.node.getChildren('LinkMark')
          if (!url || !close) return
          const isShown = isTouched({ from, to })
          const href = doc.sliceString(url.from, url.to)
          made.push(
            Decoration.mark({
              class: 'cm-link',
              attributes: isShown ? {} : { 'data-href': href, title: href },
            }).range(from + 1, Math.max(close.from, from + 2)),
          )
          if (isShown) return
          hide(from, from + 1)
          hide(close.from, to)
        }
      },
    })
  }

  for (const [from, depth] of depths) {
    const isMore = !begun.has(from)
    const isCode = codeLines.has(from) && isMore
    const [, quote = '', space = ''] =
      /^((?:[ \t]*>[ ]?)*)([ \t]*)/.exec(doc.lineAt(from).text) ?? []
    const isAtTheMargin = isMore && !isCode && space === ''
    if (isAtTheMargin) continue
    made.push(
      Decoration.line({
        class: isMore ? 'cm-list-line cm-list-more' : 'cm-list-line',
        attributes: { style: `--depth: ${depth}` },
      }).range(from),
    )
    if (isCode) continue
    const start = from + quote.length
    if (space !== '') made.push(noWidth.range(start, start + space.length))
  }

  const isSeen = ({ from, to }: Range) => visible.some((part) => from <= part.to && to >= part.from)

  for (const underline of underlinesOf(doc).filter(isSeen)) {
    const { from, to } = underline
    made.push(Decoration.mark({ class: 'cm-underlined' }).range(from, to))
    if (isTouched(underline)) continue
    hide(from, from + UNDERLINE.open.length)
    hide(to - UNDERLINE.close.length, to)
  }

  for (const link of linksOf(doc)) {
    if (!isSeen(link)) continue
    const isShown = isTouched(link)
    if (link.embeds && isPicture(link.target)) {
      if (isShown) continue
      const widget = new PictureWidget(link.target, link.alias ?? link.target, around)
      made.push(Decoration.replace({ widget }).range(link.from, link.to))
      continue
    }
    const inside = doc.sliceString(link.from, link.to)
    const bar = inside.indexOf('|')
    const start = link.from + (bar === -1 || link.alias === '' ? inside.indexOf('[[') + 2 : bar + 1)
    const className = around.exists(link.target) ? 'cm-link' : 'cm-link cm-link-new'
    made.push(
      Decoration.mark({
        class: className,
        attributes: isShown ? {} : { 'data-note': link.target },
      }).range(start, link.to - 2),
    )
    if (isShown) continue
    hide(link.from, start)
    hide(link.to - 2, link.to)
  }
  return Decoration.set(made, true)
}
