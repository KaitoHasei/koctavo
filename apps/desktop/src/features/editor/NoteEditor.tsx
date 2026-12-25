import { autocompletion, completionKeymap } from '@codemirror/autocomplete'
import {
  defaultKeymap,
  history,
  historyField,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands'
import {
  deleteMarkupBackward,
  insertNewlineContinueMarkupCommand,
  markdown,
  markdownLanguage,
} from '@codemirror/lang-markdown'
import { closeSearchPanel, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { languages } from '@codemirror/language-data'
import { Compartment, EditorState, type EditorStateConfig, Transaction } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  placeholder,
} from '@codemirror/view'
import { type RefObject, useEffect, useRef, useState } from 'react'

import type { Dropped } from '../../shared/dropped'
import { opensInBrowser } from '../../shared/web-links'
import { followAtCursor, toggleTask } from './commands'
import { type Block, blockSource, languageSource, linkSource } from './completions'
import { followOnClick, livePreview, vaultChanged } from './live-preview'
import { look } from './look'
import type { Surroundings, TableMenuRequest } from './surroundings'
import { optionIcon } from './option-icon'
import { takePictures } from './pictures'
import { TableMenu } from './TableMenu'
import { selectionBar } from './selection-bar'
import { tables } from './tables'

const REMEMBERED = { history: historyField }

export interface EditorProps {
  readonly remembered: unknown
  readonly onLeave: (remembered: unknown) => void
  readonly text: string
  readonly language: string
  readonly showsSource: boolean
  readonly listing: unknown
  readonly revision: number
  readonly startsFocused: boolean
  readonly label: string
  readonly hint: string
  readonly blocks: readonly Block[]
  readonly labels: Surroundings['labels']
  readonly phrases: Record<string, string>
  readonly notes: () => readonly string[]
  readonly linkTextFor: (path: string) => string
  readonly exists: (target: string) => boolean
  readonly pictureAt: (target: string) => string | null
  readonly pictureUrl: (target: string) => Promise<string | null>
  readonly onEdit: (text: string) => void
  readonly onCopy: (text: string) => void
  readonly onFollow: (target: string) => void
  readonly onPicture: (picture: File) => Promise<string | null>
  readonly onDropped: (dropped: Dropped) => void
}

const inLanguage = new Compartment()
const asSource = EditorView.editorAttributes.of({ class: 'cm-source' })

function wordsOf(latest: RefObject<EditorProps>, openTableMenu: Surroundings['openTableMenu']) {
  const { label, hint, blocks, labels, phrases, showsSource } = latest.current
  const around: Surroundings = {
    exists: (target) => latest.current.exists(target),
    pictureAt: (target) => latest.current.pictureAt(target),
    pictureUrl: (target) => latest.current.pictureUrl(target),
    copy: (text) => {
      latest.current.onCopy(text)
    },
    follow: (target) => {
      latest.current.onFollow(target)
    },
    openTableMenu,
    labels,
  }
  return [
    autocompletion({
      override: [
        blockSource(blocks),
        languageSource(labels.plainCode),
        linkSource(
          () => latest.current.notes(),
          (path) => latest.current.linkTextFor(path),
        ),
      ],
      icons: false,
      addToOptions: [optionIcon],
    }),
    showsSource ? asSource : [livePreview(around), tables(around)],
    selectionBar(labels.formats),
    placeholder(hint),
    EditorState.phrases.of(phrases),
    EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
  ]
}

const stateFrom = (remembered: unknown, config: EditorStateConfig) =>
  remembered === undefined
    ? EditorState.create(config)
    : EditorState.fromJSON(remembered, { extensions: config.extensions ?? [] }, REMEMBERED)

function replaceOnlyWhatDiffers(view: EditorView, text: string): void {
  const before = view.state.doc.toString()
  if (before === text) return
  const shorter = Math.min(before.length, text.length)
  let start = 0
  while (start < shorter && before[start] === text[start]) start += 1
  let end = 0
  while (end < shorter - start && before.at(-1 - end) === text.at(-1 - end)) end += 1
  view.dispatch({
    changes: {
      from: start,
      to: before.length - end,
      insert: text.slice(start, text.length - end),
    },
    annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)],
  })
}

export function NoteEditor(props: EditorProps) {
  const place = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const latest = useRef(props)
  const spoken = useRef(props.language)
  const shownAsSource = useRef(props.showsSource)
  const [tableMenu, setTableMenu] = useState<TableMenuRequest | null>(null)

  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    if (!place.current) return
    const first = latest.current
    const follow = (target: string) => {
      latest.current.onFollow(target)
    }
    const made = new EditorView({
      parent: place.current,
      state: stateFrom(first.remembered, {
        doc: first.text,
        extensions: [
          history(),
          drawSelection(),
          highlightActiveLine(),
          search({ top: true }),
          markdown({ base: markdownLanguage, addKeymap: false, codeLanguages: languages }),
          inLanguage.of(wordsOf(latest, setTableMenu)),
          keymap.of([
            { key: 'Mod-Enter', run: followAtCursor(follow) },
            { key: 'Mod-Enter', run: toggleTask },
            { key: 'Mod-f', run: openSearchPanel },
            ...completionKeymap,
            { key: 'Enter', run: insertNewlineContinueMarkupCommand({ nonTightLists: false }) },
            { key: 'Backspace', run: deleteMarkupBackward },
            ...searchKeymap,
            ...historyKeymap,
            ...defaultKeymap,
            indentWithTab,
          ]),
          followOnClick(follow, (href) => {
            if (opensInBrowser(href)) window.open(href)
          }),
          takePictures(
            (picture) => latest.current.onPicture(picture),
            (dropped) => {
              latest.current.onDropped(dropped)
            },
          ),
          look,
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            const isFromOutside = update.transactions.some((one) =>
              one.annotation(Transaction.remote),
            )
            if (update.docChanged && !isFromOutside)
              latest.current.onEdit(update.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = made
    if (first.startsFocused) made.focus()
    return () => {
      latest.current.onLeave(made.state.toJSON(REMEMBERED))
      made.destroy()
      view.current = null
    }
  }, [])

  useEffect(() => {
    if (!view.current || spoken.current === props.language) return
    spoken.current = props.language
    closeSearchPanel(view.current)
    view.current.dispatch({ effects: inLanguage.reconfigure(wordsOf(latest, setTableMenu)) })
  }, [props.language])

  useEffect(() => {
    if (!view.current || shownAsSource.current === props.showsSource) return
    shownAsSource.current = props.showsSource
    view.current.dispatch({ effects: inLanguage.reconfigure(wordsOf(latest, setTableMenu)) })
  }, [props.showsSource])

  useEffect(() => {
    view.current?.dispatch({ effects: vaultChanged.of(null) })
  }, [props.listing])

  useEffect(() => {
    if (view.current) replaceOnlyWhatDiffers(view.current, latest.current.text)
  }, [props.revision])

  return (
    <>
      <div ref={place} />
      {tableMenu && (
        <TableMenu
          request={tableMenu}
          labels={props.labels.table}
          onClosed={() => {
            setTableMenu(null)
          }}
        />
      )}
    </>
  )
}
