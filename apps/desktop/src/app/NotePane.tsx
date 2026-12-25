import { folderOf, titleOf } from '@app/core'
import { Ellipsis, Eye, FileCode, Link2, Pencil, Trash2 } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from 'zustand'

import { NoteEditor } from '../features/editor'
import { MENU, MENU_ITEM } from '../shared/ui/menu'
import { blocksIn, formatLabelsIn, phrasesIn, tableLabelsIn } from './blocks'
import { NoteTitle } from './NoteTitle'
import { startNaming, startWriting } from './focus'
import { languageOf } from './i18n'
import type { Memory } from './memory'
import { TroubleBar } from './TroubleBar'
import type { Side, Workspace } from './workspace/workspace'

interface NotePaneProps {
  readonly isMac: boolean
  readonly memory: Memory
  readonly tab: number
  readonly side: Side
  readonly workspace: Workspace
  readonly titleField: RefObject<HTMLInputElement | null>
  readonly onOpen: (path: string) => void
}

export function NotePane({
  isMac,
  memory,
  tab,
  side,
  workspace,
  titleField,
  onOpen,
}: NotePaneProps) {
  const { t, i18n } = useTranslation()
  const linksHere = useStore(side.store, (state) => state.linksHere)
  const listing = useStore(workspace.store, (state) => state.vault)
  const note = useStore(side.store, (state) => state.note)
  const [remembered] = useState(() => memory.get(tab))
  const [showsSource, setShowsSource] = useState(remembered?.showsSource ?? false)
  const page = useRef<HTMLDivElement>(null)
  const scrolled = useRef(remembered?.scrolled ?? 0)

  useLayoutEffect(() => {
    const { current } = scrolled
    if (current === 0) return
    const scroll = () => page.current?.scrollTo({ top: current })
    scroll()
    const frame = requestAnimationFrame(scroll)
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [])

  if (!note) return null
  const { path, startsAt } = note
  const { store } = workspace

  return (
    <div className="@container flex min-w-0 flex-1 flex-col">
      <TroubleBar note={note} side={side} />
      <div className="text-muted-foreground flex items-center justify-between gap-4 px-6 py-2 text-sm">
        <span className="truncate">{path.replace(/\.md$/i, '').replaceAll('/', ' / ')}</span>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            aria-label={t('note.menu')}
            className="hover:bg-muted focus-visible:outline-ring rounded-sm p-1.5 focus-visible:outline-2"
          >
            <Ellipsis aria-hidden className="size-4" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              className={MENU}
              onCloseAutoFocus={(event) => {
                event.preventDefault()
              }}
            >
              <DropdownMenu.Item
                className={MENU_ITEM}
                onSelect={() => {
                  setTimeout(() => {
                    startNaming(titleField.current)
                  })
                }}
              >
                <Pencil aria-hidden />
                {t('note.rename')}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className={MENU_ITEM}
                onSelect={() => {
                  setShowsSource(!showsSource)
                  setTimeout(startWriting)
                }}
              >
                {showsSource ? <Eye aria-hidden /> : <FileCode aria-hidden />}
                {showsSource ? t('note.showFormatted') : t('note.showSource')}
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className={`${MENU_ITEM} text-destructive`}
                onSelect={() => void workspace.discard(path)}
              >
                <Trash2 aria-hidden />
                {t('note.discard')}
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <div
        ref={page}
        className="flex-1 overflow-y-auto px-5 pt-4 @lg:px-10"
        onScroll={(event) => {
          scrolled.current = event.currentTarget.scrollTop
        }}
      >
        <article className="mx-auto max-w-[42rem]">
          <NoteTitle
            key={`title-${note.opened}`}
            path={path}
            field={titleField}
            startsSelected={startsAt === 'title'}
            onRename={(title) => workspace.rename(title, side)}
            onDone={startWriting}
          />
          <div>
            <NoteEditor
              key={`text-${note.opened}`}
              text={note.text}
              remembered={remembered?.editor}
              onLeave={(editor) =>
                memory.set(tab, { editor, scrolled: scrolled.current, showsSource })
              }
              showsSource={showsSource}
              language={languageOf(i18n.language)}
              listing={listing}
              revision={note.revision}
              startsFocused={startsAt === 'text'}
              label={t('note.body')}
              hint={t('note.hint')}
              blocks={blocksIn(t)}
              labels={{
                task: t('editor.task'),
                missingPicture: t('editor.missingPicture'),
                copy: t('editor.copy'),
                copied: t('editor.copied'),
                plainCode: t('editor.plainCode'),
                table: tableLabelsIn(t),
                formats: formatLabelsIn(t, isMac),
              }}
              onCopy={(code) => {
                workspace.copy(code)
              }}
              phrases={phrasesIn(t)}
              notes={() => store.getState().vault?.notes ?? []}
              linkTextFor={(other) => store.getState().titles.linkTextFor(other)}
              exists={(target) => store.getState().titles.resolve(target, path) !== null}
              pictureAt={(target) => store.getState().pictureAt(target, path)}
              pictureUrl={(target) => workspace.pictureUrl(target, path)}
              onEdit={(text) => {
                side.edit(text)
              }}
              onFollow={(target) => {
                void workspace.follow(target, side).then(() => {
                  if (store.getState().focused !== side) setTimeout(startWriting)
                })
              }}
              onPicture={(picture) => side.addPicture(picture)}
              onDropped={({ files, folders }) =>
                void workspace.addFiles(folderOf(path), files, folders)
              }
            />
          </div>
          {linksHere.length === 0 ? null : (
            <section
              aria-labelledby={`links-here-${side.id}`}
              className="border-t pt-4 pb-10 text-sm"
            >
              <h2 id={`links-here-${side.id}`} className="text-muted-foreground mb-2 font-semibold">
                <Link2 aria-hidden className="mr-2 inline size-4" />
                {t('note.linksHere', { count: linksHere.length })}
              </h2>
              <ul>
                {linksHere.map((other) => (
                  <li key={other}>
                    <button
                      type="button"
                      className="text-link focus-visible:outline-ring rounded-sm py-1 underline-offset-4 hover:underline focus-visible:outline-2"
                      onClick={() => {
                        onOpen(other)
                      }}
                    >
                      {titleOf(other)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      </div>
    </div>
  )
}
