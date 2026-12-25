import { matches } from '@app/core'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Popover } from 'radix-ui'
import { type KeyboardEvent, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { fontStack, OWN_FONT } from '../../shared/fonts'
import { Button } from '../../shared/ui/Button'

export interface FontChoiceProps {
  readonly font: string
  readonly fonts: () => Promise<readonly string[]>
  readonly onFont: (font: string) => void
}

function FontList({ font, fonts, onFont }: FontChoiceProps) {
  const { t } = useTranslation()
  const id = useId()
  const [query, setQuery] = useState('')
  const [installed, setInstalled] = useState<readonly string[] | null>(null)
  const [at, setAt] = useState<number | null>(null)
  const nameOf = (one: string) => (one === OWN_FONT ? t('settings.ownFont') : one)
  const shown = [OWN_FONT, ...(installed ?? [])].filter((one) => matches(nameOf(one), query.trim()))
  const active = Math.min(at ?? Math.max(0, shown.indexOf(font)), shown.length - 1)

  useEffect(() => {
    let isCurrent = true
    fonts().then(
      (found) => {
        if (isCurrent) setInstalled(found)
      },
      () => {
        if (isCurrent) setInstalled([])
      },
    )
    return () => {
      isCurrent = false
    }
  }, [fonts])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    const chosen = shown[active]
    if (event.key === 'ArrowDown') setAt(Math.min(active + 1, shown.length - 1))
    else if (event.key === 'ArrowUp') setAt(Math.max(active - 1, 0))
    else if (event.key === 'Enter' && chosen !== undefined) onFont(chosen)
    else return
    event.preventDefault()
  }

  return (
    <>
      <input
        role="combobox"
        aria-expanded
        aria-controls={id}
        aria-label={t('settings.findFont')}
        aria-activedescendant={shown.length > 0 ? `${id}-${active}` : undefined}
        placeholder={t('settings.findFont')}
        value={query}
        spellCheck={false}
        onChange={(event) => {
          setQuery(event.target.value)
          setAt(0)
        }}
        onKeyDown={onKeyDown}
        className="placeholder:text-muted-foreground w-full border-b px-3 py-2 outline-none"
      />
      <ul
        id={id}
        role="listbox"
        aria-label={t('settings.font')}
        className="max-h-64 overflow-y-auto p-1"
      >
        {shown.map((one, number) => (
          <li
            key={one}
            id={`${id}-${number}`}
            ref={(option) => {
              if (number === active) option?.scrollIntoView({ block: 'nearest' })
            }}
            role="option"
            aria-selected={one === font}
            style={{ fontFamily: fontStack(one) }}
            className={`flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 [contain-intrinsic-size:auto_2rem] [content-visibility:auto] ${
              number === active ? 'bg-primary text-primary-foreground' : 'hover:bg-input/50'
            }`}
            onClick={() => {
              onFont(one)
            }}
          >
            <Check aria-hidden className={`size-4 shrink-0 ${one === font ? '' : 'invisible'}`} />
            <span className="truncate">{nameOf(one)}</span>
          </li>
        ))}
      </ul>
      {installed !== null && shown.length === 0 ? (
        <p role="status" className="text-muted-foreground px-3 py-2">
          {t('settings.noFont')}
        </p>
      ) : null}
    </>
  )
}

export function FontChoice({ font, fonts, onFont }: FontChoiceProps) {
  const { t } = useTranslation()
  const [isOpen, setOpen] = useState(false)
  const name = font === OWN_FONT ? t('settings.ownFont') : font
  return (
    <Popover.Root modal open={isOpen} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button aria-label={`${t('settings.font')}: ${name}`} className="max-w-56">
          <span className="truncate">{name}</span>
          <ChevronsUpDown aria-hidden />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={4}
          aria-label={t('settings.font')}
          className="bg-popover text-popover-foreground w-72 overflow-hidden rounded-md border text-sm"
        >
          <FontList
            font={font}
            fonts={fonts}
            onFont={(chosen) => {
              setOpen(false)
              onFont(chosen)
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
