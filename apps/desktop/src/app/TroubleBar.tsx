import { titleOf } from '@app/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Compare } from '../features/trouble'
import { Button } from '../shared/ui/Button'
import type { OpenNote, Side } from './workspace/workspace'

export function TroubleBar({ note, side }: { note: OpenNote; side: Side }) {
  const { t } = useTranslation()
  const [isComparing, setComparing] = useState(false)
  const { trouble } = note
  if (!trouble) return null
  return (
    <div
      role="alert"
      className="text-warning flex flex-wrap items-center gap-2 border-b px-6 py-2 text-sm font-medium"
    >
      <span className="mr-auto">{t(`trouble.${trouble.kind}`)}</span>
      {trouble.kind === 'changed' ? (
        <Button
          onClick={() => {
            setComparing(true)
          }}
        >
          {t('trouble.compare')}
        </Button>
      ) : (
        <>
          <Button
            onClick={() => {
              void (trouble.kind === 'gone' ? side.recreate() : side.save())
            }}
          >
            {t(trouble.kind === 'gone' ? 'trouble.recreate' : 'trouble.retry')}
          </Button>
          <Button
            look="destructive"
            onClick={() => {
              void side.giveUp()
            }}
          >
            {t('trouble.giveUp')}
          </Button>
        </>
      )}
      {isComparing && trouble.kind === 'changed' ? (
        <Compare
          title={titleOf(note.path)}
          mine={note.text}
          theirs={trouble.theirs.text}
          onMine={() => void side.keepMine()}
          onTheirs={() => {
            side.takeTheirs()
          }}
          onBoth={() => void side.keepBoth((title) => t('trouble.nameOfMine', { title }))}
          onClose={() => {
            setComparing(false)
          }}
        />
      ) : null}
    </div>
  )
}
