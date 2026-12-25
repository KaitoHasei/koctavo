import { Dialog } from 'radix-ui'
import { useTranslation } from 'react-i18next'

import { Button } from '../../shared/ui/Button'

interface CompareProps {
  readonly title: string
  readonly mine: string
  readonly theirs: string
  readonly onMine: () => void
  readonly onTheirs: () => void
  readonly onBoth: () => void
  readonly onClose: () => void
}

export function Compare(props: CompareProps) {
  const { title, mine, theirs, onMine, onTheirs, onBoth, onClose } = props
  const { t } = useTranslation()
  const versions = [
    { name: t('trouble.mine'), text: mine },
    { name: t('trouble.theirs'), text: theirs },
  ]
  const thenClose = (act: () => void) => () => {
    onClose()
    act()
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
        <Dialog.Content className="bg-popover text-popover-foreground fixed inset-8 m-auto flex max-h-[44rem] max-w-5xl flex-col gap-4 rounded-md border p-6">
          <Dialog.Title className="text-lg font-semibold">
            {t('trouble.title', { title })}
          </Dialog.Title>
          <Dialog.Description className="text-muted-foreground text-sm">
            {t('trouble.explain')}
          </Dialog.Description>
          <div className="grid min-h-0 flex-1 grid-cols-2 gap-4">
            {versions.map(({ name, text }) => (
              <section key={name} aria-label={name} className="flex min-h-0 flex-col gap-2">
                <h3 className="text-sm font-semibold">{name}</h3>
                <pre
                  tabIndex={0}
                  className="focus-visible:outline-ring flex-1 overflow-auto rounded-sm border p-3 font-sans text-sm whitespace-pre-wrap focus-visible:outline-2"
                >
                  {text}
                </pre>
              </section>
            ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={onClose}>{t('trouble.cancel')}</Button>
            <Button onClick={thenClose(onTheirs)}>{t('trouble.keepTheirs')}</Button>
            <Button onClick={thenClose(onMine)}>{t('trouble.keepMine')}</Button>
            <Button look="primary" onClick={thenClose(onBoth)}>
              {t('trouble.keepBoth')}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
