import { Dialog } from 'radix-ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { Problem } from '../../shared/bridge'
import { Button } from '../../shared/ui/Button'

interface NameDialogProps {
  readonly heading: string
  readonly label: string
  readonly action: string
  readonly name: string
  readonly onName: (name: string) => Promise<Problem | null>
  readonly onClose: () => void
  readonly onClosed: () => void
}

export function NameDialog(props: NameDialogProps) {
  const { heading, label, action, name, onName, onClose, onClosed } = props
  const { t } = useTranslation()
  const [typed, setTyped] = useState(name)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [isWaiting, setWaiting] = useState(false)

  const submit = async () => {
    if (isWaiting) return
    setWaiting(true)
    const refused = await onName(typed.trim())
    setWaiting(false)
    setProblem(refused)
    if (refused === null) onClose()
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
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            onClosed()
          }}
          className="bg-popover text-popover-foreground fixed top-24 left-1/2 w-[min(26rem,90vw)] -translate-x-1/2 rounded-md border p-5"
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <Dialog.Title className="font-semibold">{heading}</Dialog.Title>
            <input
              aria-label={label}
              aria-invalid={problem !== null}
              value={typed}
              spellCheck={false}
              onFocus={(event) => {
                event.target.select()
              }}
              onChange={(event) => {
                setTyped(event.target.value)
              }}
              className="border-input focus-visible:outline-ring rounded-sm border bg-transparent px-3 py-2 text-sm focus-visible:outline-2"
            />
            {problem === null ? null : (
              <p role="alert" className="text-destructive text-sm">
                {t(problem === 'taken' ? 'folder.taken' : `problem.${problem}`, { title: typed })}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button onClick={onClose}>{t('folder.cancel')}</Button>
              <Button look="primary" type="submit">
                {action}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
