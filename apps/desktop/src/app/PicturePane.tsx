import { Ellipsis, Pencil, Trash2 } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { MENU, MENU_ITEM } from '../shared/ui/menu'
import type { Workspace } from './workspace/workspace'

interface PicturePaneProps {
  readonly path: string
  readonly workspace: Workspace
  readonly onRename: (path: string) => void
}

export function PicturePane({ path, workspace, onRename }: PicturePaneProps) {
  const { t } = useTranslation()
  const [url, setUrl] = useState<string | null>(null)
  const [isMissing, setMissing] = useState(false)
  const name = path.slice(path.lastIndexOf('/') + 1)

  useEffect(() => {
    let isCurrent = true
    void workspace.pictureUrl(path).then(
      (found) => {
        if (!isCurrent) return
        setUrl(found)
        setMissing(found === null)
      },
      () => {
        if (isCurrent) setMissing(true)
      },
    )
    return () => {
      isCurrent = false
    }
  }, [path, workspace])

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="text-muted-foreground flex items-center justify-between gap-4 px-6 py-2 text-sm">
        <h2 className="truncate">{path.replaceAll('/', ' / ')}</h2>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger
            aria-label={t('picture.menu')}
            className="hover:bg-muted focus-visible:outline-ring rounded-sm p-1.5 focus-visible:outline-2"
          >
            <Ellipsis aria-hidden className="size-4" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" className={MENU}>
              <DropdownMenu.Item
                className={MENU_ITEM}
                onSelect={() => {
                  onRename(path)
                }}
              >
                <Pencil aria-hidden />
                {t('picture.rename')}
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
      <div className="grid min-h-0 flex-1 place-items-center p-6 pt-2">
        {isMissing ? (
          <p role="alert" className="text-muted-foreground">
            {t('picture.missing')}
          </p>
        ) : url === null ? null : (
          <img
            src={url}
            alt={name}
            draggable={false}
            className="max-h-full max-w-full rounded-sm object-contain"
            onError={() => {
              setMissing(true)
            }}
          />
        )}
      </div>
    </div>
  )
}
