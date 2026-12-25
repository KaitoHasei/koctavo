import { type EditorState, Prec, StateEffect, StateField } from '@codemirror/state'
import {
  type Command,
  EditorView,
  keymap,
  showTooltip,
  type Tooltip,
  type TooltipView,
  ViewPlugin,
} from '@codemirror/view'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'

import { hasWordsChosen, offeredIn, toggle, wordsToLink } from './formats'
import { LINE_KINDS, type LineKind, lineKindIn, toggleLines } from './line-kinds'
import { SelectionBar } from './SelectionBar'
import type { BarLabels } from './surroundings'

interface Showing {
  readonly isFocused: boolean
  readonly isPointing: boolean
  readonly isLinking: boolean
  readonly isDismissed: boolean
}

interface Shown extends Showing {
  readonly tooltip: Tooltip | null
}

const LINE_KEYS: Record<LineKind, string> = {
  heading1: 'Mod-1',
  heading2: 'Mod-2',
  heading3: 'Mod-3',
  numbers: 'Mod-Shift-7',
  bullets: 'Mod-Shift-8',
  tasks: 'Mod-Shift-9',
}

const changed = StateEffect.define<Partial<Showing>>()

const HIDDEN: Shown = {
  isFocused: false,
  isPointing: false,
  isLinking: false,
  isDismissed: false,
  tooltip: null,
}

function placeIn({ doc, selection: { main } }: EditorState): Pick<Tooltip, 'pos' | 'above'> {
  const isOnOneLine = doc.lineAt(main.from).number === doc.lineAt(main.to).number
  if (isOnOneLine) return { pos: main.from, above: true }
  return { pos: main.head, above: main.head < main.anchor }
}

const openLink: Command = (view) => {
  const words = wordsToLink(view.state)
  if (!words) return true
  const isChosen = !view.state.selection.main.empty
  view.dispatch({
    ...(isChosen ? {} : { selection: { anchor: words.from, head: words.to } }),
    effects: changed.of({ isLinking: true, isDismissed: false }),
  })
  return true
}

const followPointer = ViewPlugin.fromClass(
  class {
    readonly #view: EditorView
    readonly #released = () => {
      this.#listen(false)
      this.#view.dispatch({ effects: changed.of({ isPointing: false }) })
    }

    constructor(view: EditorView) {
      this.#view = view
    }

    press(): void {
      this.#listen(true)
      this.#view.dispatch({ effects: changed.of({ isPointing: true }) })
    }

    destroy(): void {
      this.#listen(false)
    }

    #listen(isWanted: boolean): void {
      for (const name of ['mouseup', 'dragend', 'blur'] as const)
        if (isWanted) window.addEventListener(name, this.#released)
        else window.removeEventListener(name, this.#released)
    }
  },
  {
    eventObservers: {
      mousedown(event) {
        if (event.button === 0) this.press()
      },
    },
  },
)

export function selectionBar(labels: BarLabels) {
  const leave = (view: EditorView) => (isBackToWords: boolean) => {
    if (isBackToWords) view.focus()
    const isFocused = isBackToWords || view.hasFocus
    view.dispatch({ effects: changed.of({ isLinking: false, isFocused }) })
  }

  const create = (view: EditorView): TooltipView => {
    const dom = document.createElement('div')
    dom.className = 'cm-selection-bar'
    const root = createRoot(dom)
    const render = () => {
      const offered = offeredIn(view.state)
      if (!offered) return
      root.render(
        createElement(SelectionBar, {
          view,
          offered,
          lineKind: lineKindIn(view.state),
          labels,
          isLinking: view.state.field(field).isLinking,
          onLink: () => {
            openLink(view)
          },
          onLeave: leave(view),
        }),
      )
    }
    render()
    return {
      dom,
      offset: { x: 0, y: 6 },
      update: render,
      destroy: () => {
        setTimeout(() => {
          root.unmount()
        })
      },
    }
  }

  const field: StateField<Shown> = StateField.define<Shown>({
    create: () => HIDDEN,
    update(before, transaction) {
      const { state, docChanged, selection, effects } = transaction
      const told = effects.filter((effect) => effect.is(changed)).map(({ value }) => value)
      if (told.length === 0 && !docChanged && !selection) return before
      const since = docChanged || selection ? { ...before, isDismissed: false } : before
      const now = told.reduce<Showing>((all, one) => ({ ...all, ...one }), since)
      const isWanted =
        (now.isFocused || now.isLinking) &&
        !now.isPointing &&
        !now.isDismissed &&
        hasWordsChosen(state)
      return { ...now, tooltip: isWanted ? { ...placeIn(state), create } : null }
    },
    provide: (from) => showTooltip.from(from, ({ tooltip }) => tooltip),
  })

  const dismiss: Command = (view) => {
    if (view.state.field(field).tooltip === null) return false
    view.dispatch({ effects: changed.of({ isDismissed: true }) })
    return true
  }

  return [
    field,
    followPointer,
    EditorView.focusChangeEffect.of((_state, isFocused) => changed.of({ isFocused })),
    Prec.high(
      keymap.of([
        { key: 'Mod-b', run: toggle('bold'), preventDefault: true },
        { key: 'Mod-i', run: toggle('italic'), preventDefault: true },
        { key: 'Mod-u', run: toggle('underline'), preventDefault: true },
        { key: 'Mod-Shift-x', run: toggle('strike'), preventDefault: true },
        { key: 'Mod-e', run: toggle('code'), preventDefault: true },
        ...LINE_KINDS.map((kind) => ({
          key: LINE_KEYS[kind],
          run: toggleLines(kind),
          preventDefault: true,
        })),
        { key: 'Mod-k', run: openLink, preventDefault: true },
        { key: 'Escape', run: dismiss },
      ]),
    ),
  ]
}
