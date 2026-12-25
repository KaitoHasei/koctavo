import { Trash2 } from 'lucide-react'
import { AlertDialog } from 'radix-ui'
import { useTranslation } from 'react-i18next'

import { Button } from '../../shared/ui/Button'

interface DiscardDialogProps {
  readonly name: string
  readonly notes: number
  readonly onDiscard: () => void
  readonly onClose: () => void
  readonly onClosed: () => void
}

export function DiscardDialog({ name, notes, onDiscard, onClose, onClosed }: DiscardDialogProps) {
  const { t } = useTranslation()
  return (
    <AlertDialog.Root
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="bg-background/70 fixed inset-0" />
        <AlertDialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            onClosed()
          }}
          className="bg-popover text-popover-foreground fixed top-24 left-1/2 flex w-[min(28rem,90vw)] -translate-x-1/2 flex-col gap-4 rounded-md border p-5"
        >
          <AlertDialog.Title className="font-semibold">
            {t('folder.discardTitle', { name })}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-muted-foreground text-sm">
            {t('folder.discardExplain', { count: notes })}
          </AlertDialog.Description>
          <div className="flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button>{t('folder.cancel')}</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button look="destructive" icon={<Trash2 aria-hidden />} onClick={onDiscard}>
                {t('note.discard')}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
