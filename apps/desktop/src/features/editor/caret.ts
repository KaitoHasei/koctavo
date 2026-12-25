export interface Caret {
  readonly from: number
  readonly to: number
}

function lengthUpTo(cell: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange()
  range.selectNodeContents(cell)
  range.setEnd(node, offset)
  return range.toString().length
}

export function caretIn(cell: HTMLElement): Caret {
  const selection = document.getSelection()
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null
  if (!range || !cell.contains(range.startContainer) || !cell.contains(range.endContainer)) {
    const end = cell.textContent.length
    return { from: end, to: end }
  }
  return {
    from: lengthUpTo(cell, range.startContainer, range.startOffset),
    to: lengthUpTo(cell, range.endContainer, range.endOffset),
  }
}

export function putCaret(cell: HTMLElement, { from, to }: Caret): void {
  cell.normalize()
  const words = cell.firstChild
  const length = words?.textContent?.length ?? 0
  document
    .getSelection()
    ?.setBaseAndExtent(words ?? cell, Math.min(from, length), words ?? cell, Math.min(to, length))
}

export function isOnOuterLine(cell: HTMLElement, side: 'first' | 'last'): boolean {
  const selection = document.getSelection()
  if (!selection?.rangeCount) return true
  const caret = selection.getRangeAt(0).getClientRects()[0]
  const all = document.createRange()
  all.selectNodeContents(cell)
  const words = all.getBoundingClientRect()
  if (!caret || words.height === 0) return true
  const middle = (caret.top + caret.bottom) / 2
  return side === 'first' ? middle < words.top + caret.height : middle > words.bottom - caret.height
}
