import { folderOf, titleOf } from '@app/core'
import { Columns2, PanelRightClose } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from 'zustand'

import { TabBar } from '../features/tabs'
import { IconButton } from '../shared/ui/IconButton'
import { EmptyPane } from './EmptyPane'
import { GraphPane } from './GraphPane'
import { Guard } from './Guard'
import { NotePane } from './NotePane'
import { PicturePane } from './PicturePane'
import { finishTyping, startWriting } from './focus'
import type { Memory } from './memory'
import type { Side, Workspace } from './workspace/workspace'

interface SidePaneProps {
  readonly side: Side
  readonly isSplit: boolean
  readonly isFocused: boolean
  readonly isMac: boolean
  readonly isVaultEmpty: boolean
  readonly memory: Memory
  readonly workspace: Workspace
  readonly onOpen: (path: string) => void
  readonly onCreate: (folder: string) => void
  readonly onCreateFolder: () => void
  readonly onFind: () => void
  readonly onCloseTab: (id: number) => void
  readonly onRenamePicture: (path: string) => void
  readonly onTabs: () => void
}

const writeOnUnless = (isLeft: boolean) => {
  if (!isLeft) setTimeout(startWriting)
}

export function SidePane(props: SidePaneProps) {
  const { side, isSplit, isFocused, isMac, isVaultEmpty, memory, workspace } = props
  const { onOpen, onCreate, onCreateFolder, onFind, onCloseTab, onRenamePicture, onTabs } = props
  const { t } = useTranslation()
  const tabs = useStore(side.store, (state) => state.tabs)
  const active = useStore(side.store, (state) => state.active)
  const current = useStore(side.store, (state) => state.note?.path ?? null)
  const opened = useStore(side.store, (state) => state.note?.opened)
  const picture = useStore(side.store, (state) => state.picture)
  const isGraph = useStore(side.store, (state) => state.isGraph)
  const titleField = useRef<HTMLInputElement>(null)
  const panel = `shown-tab-${side.id}`
  const hasTabs = tabs.length > 0

  useEffect(() => {
    onTabs()
  }, [tabs, onTabs])

  const words = () => {
    if (isVaultEmpty) return t('note.empty')
    return t(isSplit ? 'panes.pick' : 'note.pick')
  }
  const paneButton = isSplit ? (
    <IconButton
      label={t('panes.close')}
      onClick={() => {
        finishTyping()
        void workspace.closeSide(side).then(() => {
          setTimeout(startWriting)
        })
      }}
    >
      <PanelRightClose aria-hidden />
    </IconButton>
  ) : (
    <IconButton
      label={t('panes.split')}
      shortcut={isMac ? '⌘\\' : 'Ctrl+\\'}
      onClick={() => {
        workspace.split()
      }}
    >
      <Columns2 aria-hidden />
    </IconButton>
  )

  return (
    <section
      aria-label={isSplit ? t('panes.label') : undefined}
      data-focused={isFocused || undefined}
      className="flex min-w-0 flex-1 basis-0 flex-col not-first:border-l"
      onFocusCapture={() => {
        workspace.focus(side)
      }}
      onPointerDownCapture={() => {
        workspace.focus(side)
      }}
    >
      {hasTabs || isSplit ? (
        <TabBar
          tabs={tabs.map(({ id, kind, path }) => ({
            id,
            kind,
            name: kind === 'graph' ? t('graph.title') : titleOf(path),
            folder: folderOf(path),
          }))}
          active={active}
          isQuiet={!isFocused}
          panel={panel}
          closeShortcut={isMac ? '⌘W' : 'Ctrl+W'}
          onShow={(id) => {
            if (id === active) startWriting()
            else void workspace.showTab(id).then(writeOnUnless)
          }}
          onClose={onCloseTab}
          onCreate={() => {
            onCreate(folderOf(current ?? picture ?? ''))
          }}
        >
          {paneButton}
        </TabBar>
      ) : null}
      <div
        id={panel}
        data-panel
        tabIndex={-1}
        {...(hasTabs ? { role: 'tabpanel' } : {})}
        className="flex min-h-0 min-w-0 flex-1 overflow-y-auto outline-none"
      >
        {current === null || active === null ? null : (
          <Guard key={opened} fallback={t('note.broken')}>
            <NotePane
              isMac={isMac}
              memory={memory}
              tab={active}
              side={side}
              workspace={workspace}
              titleField={titleField}
              onOpen={onOpen}
            />
          </Guard>
        )}
        {picture === null ? null : (
          <PicturePane
            key={picture}
            path={picture}
            workspace={workspace}
            onRename={onRenamePicture}
          />
        )}
        {tabs.some(({ kind }) => kind === 'graph') ? (
          <GraphPane isShown={isGraph} workspace={workspace} onOpen={onOpen} />
        ) : null}
        {current !== null || picture !== null || isGraph ? null : (
          <EmptyPane
            words={words()}
            isGreeting={!isSplit}
            isMac={isMac}
            onCreate={() => {
              onCreate('')
            }}
            onCreateFolder={onCreateFolder}
            onFind={onFind}
          />
        )}
      </div>
    </section>
  )
}
