import { findLinks, findUnderlines } from '@app/core'
import type { Text } from '@codemirror/state'

function oncePerText<Found>(find: (text: string) => Found): (doc: Text) => Found {
  const known = new WeakMap<Text, Found>()
  return (doc) => {
    const before = known.get(doc)
    if (before !== undefined) return before
    const found = find(doc.toString())
    known.set(doc, found)
    return found
  }
}

const readingOf = oncePerText((text) => ({
  links: findLinks(text),
  underlines: findUnderlines(text),
}))

export const linksOf = (doc: Text) => readingOf(doc).links

export const underlinesOf = (doc: Text) => readingOf(doc).underlines
