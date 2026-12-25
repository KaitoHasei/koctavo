import { syntaxTree } from '@codemirror/language'
import { StateEffect } from '@codemirror/state'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'

import { decorate } from './marks'
import type { Surroundings } from './surroundings'

export const vaultChanged = StateEffect.define()

export function livePreview(around: Surroundings) {
  return ViewPlugin.define(
    (view) => {
      const look = (seen: EditorView) =>
        decorate(seen.state, seen.visibleRanges, seen.hasFocus, around)
      return {
        decorations: look(view),
        update(update: ViewUpdate) {
          const isParsed = syntaxTree(update.startState) !== syntaxTree(update.state)
          const isListed = update.transactions.some(({ effects }) =>
            effects.some((effect) => effect.is(vaultChanged)),
          )
          if (
            update.docChanged ||
            update.selectionSet ||
            update.viewportChanged ||
            update.focusChanged ||
            isParsed ||
            isListed
          )
            this.decorations = look(update.view)
        },
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )
}

export function followOnClick(onNote: (target: string) => void, onWeb: (href: string) => void) {
  return EditorView.domEventHandlers({
    mousedown(event) {
      if (event.button !== 0 || !(event.target instanceof Element)) return false
      const note = event.target.closest('[data-note]')?.getAttribute('data-note')
      const href = event.target.closest('[data-href]')?.getAttribute('data-href')
      if (note) onNote(note)
      else if (href) onWeb(href)
      else return false
      event.preventDefault()
      return true
    },
  })
}
