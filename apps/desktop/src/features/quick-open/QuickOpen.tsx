import { folderOf, nameProblem, titleOf } from '@app/core'
import { Dialog } from 'radix-ui'
import { type KeyboardEvent, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SearchResult } from '../../shared/bridge'

interface QuickOpenProps {
  readonly recent: readonly string[]
  readonly search: (query: string) => Promise<readonly SearchResult[]>
  readonly onOpen: (path: string) => void
  readonly onCreate: (title: string) => void
  readonly onClose: () => void
}

interface Asked {
  readonly query: string
  readonly results: readonly SearchResult[]
}

export function QuickOpen({ recent, search, onOpen, onCreate, onClose }: QuickOpenProps) {
  const { t } = useTranslation()
  const id = useId()
  const [query, setQuery] = useState('')
  const [asked, setAsked] = useState<Asked>({ query: '', results: [] })
  const [at, setAt] = useState(0)
  const wanted = query.trim()

  useEffect(() => {
    let isCurrent = true
    if (wanted !== '')
      search(wanted).then(
        (results) => {
          if (isCurrent) setAsked({ query: wanted, results })
        },
        () => undefined,
      )
    return () => {
      isCurrent = false
    }
  }, [wanted, search])

  const isAnswered = asked.query === wanted
  const results = wanted === '' ? recent.map((path) => ({ path, snippet: null })) : asked.results
  const canCreate =
    isAnswered &&
    wanted !== '' &&
    nameProblem(wanted) === null &&
    !results.some(({ path }) => titleOf(path) === wanted)
  const count = results.length + (canCreate ? 1 : 0)
  const chosen = Math.min(at, count - 1)

  const take = (number: number) => {
    const result = results[number]
    if (!result && !canCreate) return
    onClose()
    if (result) onOpen(result.path)
    else onCreate(wanted)
  }
  const takeFirstFound = async () => {
    const [first] = await search(wanted)
    if (!first && nameProblem(wanted) !== null) return
    onClose()
    if (first) onOpen(first.path)
    else onCreate(wanted)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') setAt(Math.min(chosen + 1, count - 1))
    else if (event.key === 'ArrowUp') setAt(Math.max(chosen - 1, 0))
    else if (event.key === 'Enter' && (isAnswered || wanted === '')) take(chosen)
    else if (event.key === 'Enter') void takeFirstFound()
    else return
    event.preventDefault()
  }
  const optionClass = (number: number) =>
    `cursor-pointer px-4 py-2 ${number === chosen ? 'bg-primary text-primary-foreground' : ''}`
  const intoView = (number: number) => (option: HTMLLIElement | null) => {
    if (number === chosen) option?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="bg-background/70 fixed inset-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="bg-popover text-popover-foreground fixed top-24 left-1/2 w-[min(36rem,90vw)] -translate-x-1/2 overflow-hidden rounded-md border"
        >
          <Dialog.Title className="sr-only">{t('quick.label')}</Dialog.Title>
          <input
            role="combobox"
            aria-expanded
            aria-controls={id}
            aria-label={t('quick.label')}
            aria-activedescendant={count > 0 ? `${id}-${chosen}` : undefined}
            placeholder={t('quick.label')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setAt(0)
            }}
            onKeyDown={onKeyDown}
            className="placeholder:text-muted-foreground w-full border-b px-4 py-3 outline-none"
          />
          <ul
            id={id}
            role="listbox"
            aria-label={t('quick.results')}
            className="max-h-[50vh] overflow-y-auto text-sm"
          >
            {results.map(({ path, snippet }, number) => (
              <li
                key={path}
                id={`${id}-${number}`}
                ref={intoView(number)}
                role="option"
                aria-selected={number === chosen}
                className={optionClass(number)}
                onClick={() => {
                  take(number)
                }}
              >
                <span className="font-semibold">{titleOf(path)}</span>
                <span className="ml-2 opacity-80">{folderOf(path)}</span>
                {snippet === null ? null : <p className="truncate opacity-80">{snippet}</p>}
              </li>
            ))}
            {canCreate ? (
              <li
                id={`${id}-${results.length}`}
                ref={intoView(results.length)}
                role="option"
                aria-selected={chosen === results.length}
                className={optionClass(results.length)}
                onClick={() => {
                  take(results.length)
                }}
              >
                {t('quick.create', { title: wanted })}
              </li>
            ) : null}
          </ul>
          {isAnswered && wanted !== '' && results.length === 0 ? (
            <p role="status" className="text-muted-foreground px-4 py-3 text-sm">
              {t('quick.nothing')}
            </p>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
