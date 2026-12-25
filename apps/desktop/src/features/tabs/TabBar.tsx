import { FileText, Image, Plus, Waypoints, X } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '../../shared/ui/IconButton'

export interface TabShown {
  readonly id: number
  readonly kind: 'note' | 'picture' | 'graph'
  readonly name: string
  readonly folder: string
}

interface TabBarProps {
  readonly tabs: readonly TabShown[]
  readonly active: number | null
  readonly isQuiet: boolean
  readonly panel: string
  readonly closeShortcut: string
  readonly onShow: (id: number) => void
  readonly onClose: (id: number) => void
  readonly onCreate: () => void
  readonly children: ReactNode
}

const ICONS = { note: FileText, picture: Image, graph: Waypoints }

export function TabBar(props: TabBarProps) {
  const { tabs, active, isQuiet, panel, closeShortcut, onShow, onClose, onCreate, children } = props
  const { t } = useTranslation()
  const list = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState<number | null>(null)
  const reached = tabs.find(({ id }) => id === focused) ?? tabs.find(({ id }) => id === active)
  const inReach = (reached ?? tabs[0])?.id
  const names = tabs.map(({ name }) => name)
  const isAlone = (name: string) => names.indexOf(name) === names.lastIndexOf(name)
  const tabOf = (id: number | undefined) =>
    list.current?.querySelector<HTMLElement>(`[data-tab="${id ?? ''}"]`)

  useEffect(() => {
    if (active !== null)
      list.current
        ?.querySelector(`[data-tab="${active}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, tabs.length])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const at = tabs.findIndex(({ id }) => id === inReach)
    const goTo = (to: number) => () => {
      tabOf(tabs[(to + tabs.length) % tabs.length]?.id)?.focus()
    }
    const actions: Partial<Record<string, () => void>> = {
      ArrowRight: goTo(at + 1),
      ArrowLeft: goTo(at - 1),
      Home: goTo(0),
      End: goTo(-1),
      Delete: () => {
        if (inReach === undefined) return
        if (inReach !== active) tabOf((tabs[at + 1] ?? tabs[at - 1])?.id)?.focus()
        onClose(inReach)
      },
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  return (
    <div className="bg-sidebar flex min-h-[2.5625rem] shrink-0 items-stretch border-b">
      <div
        ref={list}
        role="tablist"
        tabIndex={-1}
        aria-label={t('tabs.label')}
        className="flex min-w-0 overflow-x-auto [scrollbar-width:none]"
        onKeyDown={onKeyDown}
        onWheel={(event) => {
          event.currentTarget.scrollLeft += event.deltaY
        }}
        onBlur={() => {
          setFocused(null)
        }}
      >
        {tabs.map(({ id, kind, name, folder }) => {
          const Icon = ICONS[kind]
          const isActive = id === active
          return (
            <div
              key={id}
              role="presentation"
              className={`group relative flex w-44 min-w-28 shrink items-center border-r last:rounded-tr-lg ${
                isActive && !isQuiet ? '' : 'text-muted-foreground'
              } ${isActive ? 'bg-background' : 'hover:bg-card'}`}
              onMouseDown={(event) => {
                if (event.button === 1) event.preventDefault()
              }}
              onAuxClick={(event) => {
                if (event.button === 1) onClose(id)
              }}
            >
              <button
                type="button"
                role="tab"
                data-tab={id}
                aria-selected={isActive}
                aria-controls={panel}
                tabIndex={id === inReach ? 0 : -1}
                title={folder === '' ? name : `${folder.replaceAll('/', ' / ')} / ${name}`}
                className={`focus-visible:outline-ring flex min-w-0 flex-1 items-center gap-1.5 rounded-[inherit] py-2.5 pl-3 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                  isActive ? 'pr-8' : 'pr-2'
                }`}
                onFocus={() => {
                  setFocused(id)
                }}
                onClick={() => {
                  onShow(id)
                }}
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{name}</span>
                {folder === '' || isAlone(name) ? null : (
                  <span className="text-muted-foreground shrink-[2] truncate text-xs">
                    {folder.slice(folder.lastIndexOf('/') + 1)}
                  </span>
                )}
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label={t('tabs.close', { name })}
                title={
                  isActive
                    ? `${t('tabs.close', { name })} (${closeShortcut})`
                    : t('tabs.close', { name })
                }
                className={`hover:bg-muted hover:text-foreground absolute right-1.5 rounded-sm p-1 [&>svg]:size-3.5 ${
                  isActive
                    ? ''
                    : 'bg-card opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                }`}
                onClick={() => {
                  onClose(id)
                }}
              >
                <X aria-hidden />
              </button>
            </div>
          )
        })}
      </div>
      <div className="flex shrink-0 items-center px-1.5">
        <IconButton label={t('tabs.create')} onClick={onCreate}>
          <Plus aria-hidden />
        </IconButton>
      </div>
      <div className="ml-auto flex shrink-0 items-center px-1.5">{children}</div>
    </div>
  )
}
