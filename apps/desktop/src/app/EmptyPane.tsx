import { FolderPlus, Search, SquarePen } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '../shared/ui/Button'
import { greetingAt } from './greeting'

interface EmptyPaneProps {
  readonly words: string
  readonly isGreeting: boolean
  readonly isMac: boolean
  readonly onCreate: () => void
  readonly onCreateFolder: () => void
  readonly onFind: () => void
}

export function EmptyPane(props: EmptyPaneProps) {
  const { words, isGreeting, isMac, onCreate, onCreateFolder, onFind } = props
  const { t } = useTranslation()
  const [greeting] = useState(() => greetingAt(new Date().getHours()))
  const command = isMac ? '⌘' : 'Ctrl+'
  const actions = [
    { name: t('empty.note'), icon: SquarePen, shortcut: `${command}N`, on: onCreate },
    { name: t('empty.folder'), icon: FolderPlus, shortcut: null, on: onCreateFolder },
    { name: t('empty.find'), icon: Search, shortcut: `${command}P`, on: onFind },
  ]
  return (
    <div className="@container m-auto flex w-full max-w-80 flex-col gap-6 px-4 py-6">
      <div className="text-center">
        {isGreeting ? (
          <h2 className="mb-2 text-2xl font-semibold">{t(`empty.${greeting}`)}</h2>
        ) : null}
        <p className="text-muted-foreground text-balance">{words}</p>
      </div>
      <div className="flex flex-col gap-2">
        {actions.map(({ name, icon: Icon, shortcut, on }, at) => (
          <Button
            key={name}
            look={at === 0 ? 'primary' : 'plain'}
            icon={<Icon aria-hidden />}
            className="py-2"
            onClick={on}
          >
            <span className="mr-auto text-left whitespace-nowrap">{name}</span>
            {shortcut === null ? null : (
              <kbd
                aria-hidden
                className="hidden font-sans text-xs font-normal opacity-75 @3xs:inline"
              >
                {shortcut}
              </kbd>
            )}
          </Button>
        ))}
      </div>
    </div>
  )
}
