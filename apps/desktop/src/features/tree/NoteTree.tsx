import { folderOf, foldersAbove } from '@app/core'
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  FileText,
  Folder,
  FolderOpen,
  FolderInput,
  FolderPlus,
  Image,
  ImagePlus,
  Pencil,
  Search,
  SquarePen,
  Trash2,
} from 'lucide-react'
import { ContextMenu } from 'radix-ui'
import { type KeyboardEvent, type MouseEvent, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '../../shared/ui/IconButton'
import { MENU, MENU_ITEM } from '../../shared/ui/menu'
import { useDragging } from './dragging'
import { type Row, rowsOf, type Shown } from './rows'

interface TreeProps {
  readonly shown: Shown
  readonly current: string | null
  readonly unfolded: ReadonlySet<string>
  readonly onUnfold: (folder: string, isUnfolded: boolean) => void
  readonly onUnfoldAll: (isUnfolded: boolean) => void
  readonly onOpen: (path: string) => void
  readonly onOpenPicture: (path: string) => void
  readonly onOpenBeside: (kind: 'note' | 'picture', path: string) => void
  readonly onRename: (path: string) => void
  readonly onDiscard: (path: string) => void
  readonly findShortcut: string
  readonly onFind: () => void
  readonly createShortcut: string
  readonly onCreate: () => void
  readonly onCreateIn: (folder: string) => void
  readonly onCreateFolder: (parent: string) => void
  readonly onRenameFolder: (path: string) => void
  readonly onDiscardFolder: (path: string) => void
  readonly onRenamePicture: (path: string) => void
  readonly onAddPictures: () => void
  readonly onAddPicturesIn: (folder: string) => void
  readonly onMove: (path: string, folder: string) => void
  readonly onAddFiles: (folder: string, files: File[], folders: string[]) => void
}

const ICONS = { note: FileText, picture: Image }

export function NoteTree(props: TreeProps) {
  const { shown, current, unfolded, onUnfold, onUnfoldAll } = props
  const { onOpen, onOpenPicture, onOpenBeside, onRename, onDiscard } = props
  const { findShortcut, onFind } = props
  const { createShortcut, onCreate, onCreateIn, onCreateFolder, onRenameFolder, onDiscardFolder } =
    props
  const { onRenamePicture, onAddPictures, onAddPicturesIn, onMove, onAddFiles } = props
  const { t } = useTranslation()
  const [focused, setFocused] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const hasChosen = useRef(false)
  const [menuRow, setMenuRow] = useState<Row | null>(null)
  const isOpen = (folder: string) => unfolded.has(folder)
  const rows = useMemo(() => rowsOf(shown, (folder) => unfolded.has(folder)), [shown, unfolded])
  const found = rows.findIndex(({ path }) => path === (focused ?? current))
  const at = Math.max(0, found)

  const createInside = (create: (folder: string) => void) => (folder: string) => {
    onUnfold(folder, true)
    create(folder)
  }
  const choose = (row: Row) => {
    setFocused(row.path)
    if (row.kind === 'folder') onUnfold(row.path, !isOpen(row.path))
    else if (row.kind === 'picture') onOpenPicture(row.path)
    else onOpen(row.path)
  }
  const focusRow = (to: number) => {
    const row = rows[Math.min(Math.max(to, 0), rows.length - 1)]
    if (!row) return
    setFocused(row.path)
    list.current?.children[rows.indexOf(row)]
      ?.querySelector<HTMLElement>('[role=treeitem]')
      ?.focus()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.currentTarget.contains(event.target as Node)) return
    const row = rows[at]
    if (!row || event.ctrlKey || event.metaKey || event.altKey) return
    const isFolder = row.kind === 'folder'
    const actions: Partial<Record<string, () => void>> = {
      ArrowDown: () => {
        focusRow(at + 1)
      },
      ArrowUp: () => {
        focusRow(at - 1)
      },
      Home: () => {
        focusRow(0)
      },
      End: () => {
        focusRow(rows.length - 1)
      },
      ArrowRight: () => {
        if (isFolder && !isOpen(row.path)) onUnfold(row.path, true)
        else if (isFolder) focusRow(at + 1)
      },
      ArrowLeft: () => {
        if (isFolder && isOpen(row.path)) onUnfold(row.path, false)
        else focusRow(rows.findIndex(({ path }) => path === foldersAbove(row.path)[0]))
      },
      Enter: () => {
        choose(row)
      },
      F2: () => {
        if (isFolder) onRenameFolder(row.path)
        else if (row.kind === 'picture') onRenamePicture(row.path)
        else onRename(row.path)
      },
      Delete: () => {
        if (isFolder) onDiscardFolder(row.path)
        else onDiscard(row.path)
      },
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  const rowUnder = (target: EventTarget) => {
    const item = target instanceof Element ? target.closest('li') : null
    return item ? rows[[...(list.current?.children ?? [])].indexOf(item)] : undefined
  }
  const { target, ofRow, ofTree } = useDragging({ rowUnder, onMove, onAddFiles })
  const aimMenu = (event: MouseEvent) => {
    const row = rowUnder(event.target)
    if (row) setMenuRow(row)
    else event.preventDefault()
  }
  const act = (on: (path: string) => void) => () => {
    hasChosen.current = true
    if (menuRow) on(menuRow.path)
  }

  const itemsOf = (row: Row) => {
    if (row.kind === 'folder')
      return [
        { name: t('note.createHere'), icon: SquarePen, on: createInside(onCreateIn) },
        { name: t('folder.createHere'), icon: FolderPlus, on: createInside(onCreateFolder) },
        { name: t('picture.addHere'), icon: ImagePlus, on: createInside(onAddPicturesIn) },
        { name: t('folder.rename'), icon: Pencil, on: onRenameFolder },
        { name: t('note.discard'), icon: Trash2, on: onDiscardFolder, isDestructive: true },
      ]
    const { kind } = row
    const beside = {
      name: t('panes.beside'),
      icon: Columns2,
      on: (path: string) => {
        onOpenBeside(kind, path)
      },
    }
    return [
      ...(kind === 'picture'
        ? [
            { name: t('picture.open'), icon: Image, on: onOpenPicture },
            beside,
            { name: t('picture.rename'), icon: Pencil, on: onRenamePicture },
          ]
        : [beside, { name: t('note.rename'), icon: Pencil, on: onRename }]),
      { name: t('note.discard'), icon: Trash2, on: onDiscard, isDestructive: true },
    ]
  }
  const iconOf = (row: Row) => {
    if (row.kind !== 'folder') return ICONS[row.kind]
    return isOpen(row.path) ? FolderOpen : Folder
  }
  const placesFor = (row: Row | null) =>
    row === null || row.kind === 'folder'
      ? []
      : ['', ...shown.folders].filter((folder) => folder !== folderOf(row.path))
  const places = placesFor(menuRow)
  const isAnyOpen = shown.folders.some(isOpen)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <div className="flex items-center">
        <span className="mr-auto">
          <IconButton label={t('note.find')} shortcut={findShortcut} onClick={onFind}>
            <Search aria-hidden />
          </IconButton>
        </span>
        <IconButton label={t('note.create')} shortcut={createShortcut} onClick={onCreate}>
          <SquarePen aria-hidden />
        </IconButton>
        <IconButton
          label={t('folder.create')}
          onClick={() => {
            onCreateFolder('')
          }}
        >
          <FolderPlus aria-hidden />
        </IconButton>
        <IconButton label={t('picture.add')} onClick={onAddPictures}>
          <ImagePlus aria-hidden />
        </IconButton>
        <IconButton
          label={t(isAnyOpen ? 'folder.collapseAll' : 'folder.expandAll')}
          disabled={shown.folders.length === 0}
          onClick={() => {
            onUnfoldAll(!isAnyOpen)
          }}
        >
          {isAnyOpen ? <ChevronsDownUp aria-hidden /> : <ChevronsUpDown aria-hidden />}
        </IconButton>
      </div>
      <nav
        className={`-mx-1 min-h-0 flex-1 overflow-y-auto rounded-sm px-1 ${
          target === '' ? 'outline-ring outline-2 -outline-offset-2' : ''
        }`}
        {...ofTree}
      >
        <ContextMenu.Root
          onOpenChange={(isOpened) => {
            if (isOpened) hasChosen.current = false
          }}
        >
          <ContextMenu.Trigger asChild onContextMenu={aimMenu} onPointerDown={aimMenu}>
            <ul ref={list} role="tree" aria-label={t('vault.notes')} onKeyDown={onKeyDown}>
              {rows.map((row, number) => {
                const Icon = iconOf(row)
                return (
                  <li
                    key={row.path}
                    role="none"
                    className="[contain-intrinsic-size:auto_2rem] [content-visibility:auto]"
                  >
                    <div
                      role="treeitem"
                      data-path={row.path}
                      {...ofRow(row)}
                      aria-level={row.level + 1}
                      aria-selected={row.path === current}
                      {...(row.kind === 'folder' ? { 'aria-expanded': isOpen(row.path) } : {})}
                      tabIndex={number === at ? 0 : -1}
                      title={row.name}
                      style={{ paddingLeft: `${row.level * 0.875 + 0.25}rem` }}
                      className={`focus-visible:outline-ring flex h-8 cursor-pointer items-center gap-1.5 rounded-sm pr-2 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                        row.path === current ? 'bg-card font-semibold' : 'hover:bg-card'
                      } ${row.kind === 'folder' ? 'text-muted-foreground' : ''} ${
                        target === row.path
                          ? 'bg-card outline-ring outline-2 -outline-offset-2'
                          : ''
                      }`}
                      onClick={() => {
                        choose(row)
                      }}
                      onFocus={() => {
                        setFocused(row.path)
                      }}
                    >
                      {row.kind === 'folder' ? (
                        <ChevronRight
                          aria-hidden
                          className={`size-3.5 shrink-0 ${isOpen(row.path) ? 'rotate-90' : ''}`}
                        />
                      ) : (
                        <span className="w-3.5 shrink-0" />
                      )}
                      <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                      <span className="truncate">{row.name}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </ContextMenu.Trigger>
          <ContextMenu.Portal>
            <ContextMenu.Content
              className={MENU}
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                if (!hasChosen.current)
                  focusRow(rows.findIndex(({ path }) => path === menuRow?.path))
              }}
            >
              {(menuRow ? itemsOf(menuRow) : []).map(({ name, icon: Icon, on, ...rest }) => (
                <ContextMenu.Item
                  key={name}
                  className={`${MENU_ITEM} ${'isDestructive' in rest ? 'text-destructive' : ''}`}
                  onSelect={act(on)}
                >
                  <Icon aria-hidden />
                  {name}
                </ContextMenu.Item>
              ))}
              {places.length === 0 ? null : (
                <ContextMenu.Sub>
                  <ContextMenu.SubTrigger className={MENU_ITEM}>
                    <FolderInput aria-hidden />
                    <span className="mr-auto">{t('file.move')}</span>
                    <ChevronRight aria-hidden />
                  </ContextMenu.SubTrigger>
                  <ContextMenu.Portal>
                    <ContextMenu.SubContent
                      className={`${MENU} max-h-(--radix-context-menu-content-available-height) max-w-[min(26rem,90vw)] overflow-y-auto`}
                    >
                      {places.map((folder) => (
                        <ContextMenu.Item
                          key={folder}
                          className={MENU_ITEM}
                          onSelect={act((path) => {
                            onMove(path, folder)
                          })}
                        >
                          <span className="truncate">
                            {folder === '' ? t('file.top') : folder.replaceAll('/', ' / ')}
                          </span>
                        </ContextMenu.Item>
                      ))}
                    </ContextMenu.SubContent>
                  </ContextMenu.Portal>
                </ContextMenu.Sub>
              )}
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>
      </nav>
    </div>
  )
}
