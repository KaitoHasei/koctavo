import { folderOf, isInside, pictureTitle, renamedPicture, titleForPicture } from '@app/core'
import { BookPlus, FolderOpen, Settings, Waypoints } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from 'zustand'

import { DiscardDialog, NameDialog } from '../features/folder'
import { QuickOpen } from '../features/quick-open'
import { SettingsDialog } from '../features/settings'
import { ThemeButton } from '../features/theme'
import { NoteTree } from '../features/tree'
import { VaultList, VaultMenu, VaultRows } from '../features/vaults'
import type { KnownVault, Problem } from '../shared/bridge'
import { applyFont } from '../shared/fonts'
import { Button } from '../shared/ui/Button'
import { IconButton } from '../shared/ui/IconButton'
import { Logo } from './Logo'
import { SidePane } from './SidePane'
import { Toasts } from './Toasts'
import {
  finishTyping,
  goToPane,
  returnIfLost,
  returnToTree,
  startNamingShown,
  startWriting,
} from './focus'
import { changeLanguage, languageOf } from './i18n'
import { forgetClosed, type Memory } from './memory'
import type { Side, Workspace } from './workspace/workspace'

const MOST_SHOWN = 50
const PICTURES = '.png,.jpg,.jpeg,.gif,.webp'

type Asking =
  | { readonly about: 'create'; readonly parent: string }
  | { readonly about: 'rename' | 'discard' | 'picture'; readonly path: string }

const lastName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const inside = (folder: string, name: string) => (folder === '' ? name : `${folder}/${name}`)

export function App({ workspace, isMac }: { workspace: Workspace; isMac: boolean }) {
  const { t, i18n } = useTranslation()
  const { store } = workspace
  const isReady = useStore(store, (state) => state.isReady)
  const isChoosing = useStore(store, (state) => state.isChoosing)
  const vault = useStore(store, (state) => state.vault)
  const vaults = useStore(store, (state) => state.vaults)
  const recent = useStore(store, (state) => state.recent)
  const toasts = useStore(store, (state) => state.toasts)
  const sides = useStore(store, (state) => state.sides)
  const focused = useStore(store, (state) => state.focused)
  const current = useStore(focused.store, (state) => state.note?.path ?? null)
  const picture = useStore(focused.store, (state) => state.picture)
  const tabs = useStore(focused.store, (state) => state.tabs)
  const active = useStore(focused.store, (state) => state.active)
  const isGraph = useStore(focused.store, (state) => state.isGraph)
  const unfolded = useStore(store, (state) => state.unfolded)
  const theme = useStore(store, (state) => state.theme)
  const font = useStore(store, (state) => state.font)
  const [isFinding, setFinding] = useState(false)
  const [isSetting, setSetting] = useState(false)
  const [isCreatingVault, setCreatingVault] = useState(false)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [memory] = useState<Memory>(() => new Map())
  const treePlace = useRef('')
  const picker = useRef<HTMLInputElement>(null)
  const pickedFor = useRef('')
  const folder = folderOf(current ?? picture ?? '')

  const open = (path: string) => {
    const shown = workspace.showing(path)
    if (shown) {
      workspace.focus(shown)
      setTimeout(startWriting)
    } else void workspace.open(path)
  }
  const create = (where: string, side: Side = focused) => {
    finishTyping()
    void workspace.createUntitled(where, t('note.untitled'), side).then((isCreated) => {
      if (!isCreated) startWriting()
    })
  }
  const rename = (path: string) => {
    const shown = workspace.showing(path)
    if (shown) {
      workspace.focus(shown)
      setTimeout(startNamingShown)
    } else void workspace.open(path, 'title')
  }

  const pickPictures = (where: string) => {
    pickedFor.current = where
    picker.current?.click()
  }
  const move = (path: string, where: string) => {
    void workspace.move(path, where).then(() => {
      returnIfLost(inside(where, lastName(path)))
    })
  }
  const openVault = (known: KnownVault) => {
    void workspace.openVault(known).then(() => {
      returnIfLost('')
    })
  }

  const forgetVault = (known: KnownVault) => {
    void workspace.forgetVault(known).then(() => {
      returnIfLost('')
    })
  }

  const writeOnUnless = (isLeft: boolean) => {
    if (!isLeft) setTimeout(startWriting)
  }
  const closeTab = (id: number) => {
    if (sides.some((side) => side.now.active === id)) finishTyping()
    void workspace.closeTab(id).then(writeOnUnless)
  }

  const [forgetUnused] = useState(() => () => {
    forgetClosed(
      memory,
      store.getState().sides.flatMap((side) => side.now.tabs),
    )
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isCommand = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.altKey
      if (!vault || isChoosing || asking || isSetting || isCreatingVault) return
      if (event.key === 'Tab' && event.ctrlKey && !isFinding) {
        event.preventDefault()
        if (tabs.length < 2 && active !== null) return
        finishTyping()
        void workspace.showNextTab(event.shiftKey ? -1 : 1).then(writeOnUnless)
        return
      }
      if (!isCommand || event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key === 'p') setFinding(true)
      else if (key === '\\' && !isFinding) {
        if (tabs.length === 0 && sides.length === 1) return
        finishTyping()
        workspace.split()
        setTimeout(goToPane)
      } else if (key === 'n' && !isFinding) create(folder)
      else if (key === 'w' && !isFinding) {
        if (active !== null) closeTab(active)
        else if (sides.length > 1) void workspace.closeSide(focused).then(goToPane)
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  })

  const ask = (about: Asking, path: string) => {
    treePlace.current = path
    setAsking(about)
  }
  const placed = async (place: string, asked: Promise<Problem | null>) => {
    const problem = await asked
    if (problem === null) treePlace.current = place
    return problem
  }
  const stopAsking = () => {
    setAsking(null)
  }
  const messages = (
    <Toasts
      toasts={toasts}
      onDismiss={(id) => {
        workspace.dismiss(id)
      }}
    />
  )

  const settings = isSetting ? (
    <SettingsDialog
      font={font}
      fonts={workspace.fonts}
      onFont={(chosen) => {
        workspace.setFont(chosen)
        applyFont(document.documentElement, chosen)
      }}
      theme={theme}
      language={languageOf(i18n.language)}
      vaults={
        <VaultRows
          vaults={vaults}
          onOpen={(known) => {
            setSetting(false)
            openVault(known)
          }}
          onCreate={() => {
            setSetting(false)
            setCreatingVault(true)
          }}
          onAdd={() => {
            setSetting(false)
            void workspace.chooseVault()
          }}
          onForget={forgetVault}
        />
      }
      onTheme={(chosen) => {
        workspace.setTheme(chosen)
      }}
      onLanguage={(chosen) => {
        workspace.setLanguage(chosen)
        void changeLanguage(chosen)
      }}
      onClose={() => {
        setSetting(false)
      }}
    />
  ) : null
  const vaultDialog = isCreatingVault ? (
    <NameDialog
      heading={t('vault.create')}
      label={t('vault.name')}
      action={t('vault.createAction')}
      name=""
      onName={(name) => workspace.createVault(name)}
      onClose={() => {
        setCreatingVault(false)
      }}
      onClosed={() => {
        returnToTree('')
      }}
    />
  ) : null
  const settingsButton = (
    <IconButton
      label={t('settings.title')}
      onClick={() => {
        setSetting(true)
      }}
    >
      <Settings aria-hidden />
    </IconButton>
  )

  if (!isReady)
    return (
      <main aria-busy className="h-dvh">
        <span className="sr-only">{t('app.opening')}</span>
      </main>
    )
  if (!vault)
    return (
      <main
        inert={isChoosing}
        className="grid h-dvh place-content-center justify-items-start gap-6 p-10"
      >
        <h1>
          <Logo size="large" />
        </h1>
        <p className="max-w-md">{t('welcome.pitch')}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            look="primary"
            icon={<FolderOpen aria-hidden />}
            onClick={() => void workspace.chooseVault()}
          >
            {t('welcome.choose')}
          </Button>
          <Button
            icon={<BookPlus aria-hidden />}
            onClick={() => {
              setCreatingVault(true)
            }}
          >
            {t('vault.create')}
          </Button>
        </div>
        <VaultList vaults={vaults} onOpen={openVault} onForget={forgetVault} />
        <div className="fixed top-3 right-3">{settingsButton}</div>
        {settings}
        {vaultDialog}
        {messages}
      </main>
    )

  const isThere = new Set(vault.notes)
  const shown = [...new Set([...recent, ...vault.notes])].filter((path) => isThere.has(path))
  return (
    <div inert={isChoosing} className="flex h-dvh">
      <aside className="bg-sidebar flex w-64 shrink-0 flex-col gap-3 border-r p-3">
        <div className="flex items-center justify-between pl-1">
          <Logo size="small" />
          <IconButton
            label={t('graph.title')}
            aria-pressed={isGraph}
            onClick={() => void workspace.showGraph()}
          >
            <Waypoints aria-hidden />
          </IconButton>
        </div>
        <NoteTree
          findShortcut={isMac ? '⌘P' : 'Ctrl+P'}
          onFind={() => {
            setFinding(true)
          }}
          shown={vault}
          current={current ?? picture}
          unfolded={unfolded}
          onUnfold={(one, isUnfolded) => {
            workspace.unfold(one, isUnfolded)
          }}
          onUnfoldAll={(isUnfolded) => {
            workspace.unfoldAll(isUnfolded)
          }}
          onOpen={open}
          onOpenPicture={(path) => void workspace.openPicture(path)}
          onOpenBeside={(kind, path) => {
            finishTyping()
            void workspace.openBeside({ kind, path })
          }}
          onRename={rename}
          onDiscard={(path) => void workspace.discard(path)}
          createShortcut={isMac ? '⌘N' : 'Ctrl+N'}
          onCreate={() => {
            create(folder)
          }}
          onCreateIn={(where) => {
            create(where)
          }}
          onCreateFolder={(parent) => {
            ask({ about: 'create', parent }, parent)
          }}
          onRenameFolder={(path) => {
            ask({ about: 'rename', path }, path)
          }}
          onDiscardFolder={(path) => {
            ask({ about: 'discard', path }, path)
          }}
          onRenamePicture={(path) => {
            ask({ about: 'picture', path }, path)
          }}
          onAddPictures={() => {
            pickPictures(folder)
          }}
          onAddPicturesIn={pickPictures}
          onMove={move}
          onAddFiles={(where, files, folders) => void workspace.addFiles(where, files, folders)}
        />
        <div className="flex items-center gap-1">
          <VaultMenu
            name={vault.name}
            vaults={vaults}
            onOpen={openVault}
            onCreate={() => {
              setCreatingVault(true)
            }}
            onAdd={() => void workspace.chooseVault()}
            onForget={forgetVault}
          />
          <ThemeButton
            theme={theme}
            onChoose={(chosen) => {
              workspace.setTheme(chosen)
            }}
          />
          {settingsButton}
        </div>
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          accept={PICTURES}
          aria-label={t('picture.add')}
          onChange={({ target }) => {
            const files = [...(target.files ?? [])]
            target.value = ''
            if (files.length > 0) void workspace.addFiles(pickedFor.current, files)
          }}
        />
      </aside>
      <main className="flex min-w-0 flex-1">
        {sides.map((side) => (
          <SidePane
            key={side.id}
            side={side}
            isSplit={sides.length > 1}
            isFocused={side === focused}
            isMac={isMac}
            isVaultEmpty={vault.notes.length === 0}
            memory={memory}
            workspace={workspace}
            onOpen={open}
            onCreate={(where) => {
              create(where, side)
            }}
            onCreateFolder={() => {
              ask({ about: 'create', parent: '' }, '')
            }}
            onFind={() => {
              setFinding(true)
            }}
            onCloseTab={closeTab}
            onRenamePicture={(path) => {
              ask({ about: 'picture', path }, path)
            }}
            onTabs={forgetUnused}
          />
        ))}
      </main>
      {asking?.about === 'create' ? (
        <NameDialog
          heading={
            asking.parent === ''
              ? t('folder.create')
              : t('folder.createIn', { name: lastName(asking.parent) })
          }
          label={t('folder.name')}
          action={t('folder.createAction')}
          name=""
          onName={(name) =>
            placed(inside(asking.parent, name), workspace.createFolder(asking.parent, name))
          }
          onClose={stopAsking}
          onClosed={() => {
            returnToTree(treePlace.current)
          }}
        />
      ) : null}
      {asking?.about === 'rename' ? (
        <NameDialog
          heading={t('folder.renameTitle', { name: lastName(asking.path) })}
          label={t('folder.name')}
          action={t('folder.rename')}
          name={lastName(asking.path)}
          onName={(name) =>
            placed(inside(folderOf(asking.path), name), workspace.renameFolder(asking.path, name))
          }
          onClose={stopAsking}
          onClosed={() => {
            returnToTree(treePlace.current)
          }}
        />
      ) : null}
      {asking?.about === 'picture' ? (
        <NameDialog
          heading={t('folder.renameTitle', { name: lastName(asking.path) })}
          label={t('picture.name')}
          action={t('picture.rename')}
          name={pictureTitle(asking.path)}
          onName={(name) =>
            placed(
              renamedPicture(asking.path, titleForPicture(asking.path, name)),
              workspace.renamePicture(asking.path, name),
            )
          }
          onClose={stopAsking}
          onClosed={() => {
            returnToTree(treePlace.current)
          }}
        />
      ) : null}
      {asking?.about === 'discard' ? (
        <DiscardDialog
          name={lastName(asking.path)}
          notes={vault.notes.filter((path) => isInside(path, asking.path)).length}
          onDiscard={() => void workspace.discardFolder(asking.path)}
          onClose={stopAsking}
          onClosed={() => {
            returnToTree(treePlace.current)
          }}
        />
      ) : null}
      {isFinding ? (
        <QuickOpen
          recent={shown.slice(0, MOST_SHOWN)}
          search={workspace.search}
          onOpen={open}
          onCreate={(title) => {
            void workspace.create(folder, title)
          }}
          onClose={() => {
            setFinding(false)
          }}
        />
      ) : null}
      {settings}
      {vaultDialog}
      {messages}
    </div>
  )
}
