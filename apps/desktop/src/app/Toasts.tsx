import type { TFunction } from 'i18next'
import { CircleCheck, CircleX, TriangleAlert, X } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '../shared/ui/IconButton'
import { type Message, type Toast, toneOf } from './workspace/messages'

const LONG_ENOUGH_TO_READ = 6000

const LOOKS = {
  done: { icon: CircleCheck, color: 'text-success' },
  warning: { icon: TriangleAlert, color: 'text-warning' },
  failed: { icon: CircleX, color: 'text-destructive' },
}

function wordsOf(message: Message, t: TFunction): { title: string; detail?: string } {
  switch (message.about) {
    case 'problem':
      return { title: t(`problem.${message.problem}`, { title: message.title }) }
    case 'skipped':
      return { title: t('message.skipped', { titles: message.titles.join(', ') }) }
    case 'added':
      return { title: t('message.added', { count: message.count }) }
    case 'moved':
      return {
        title: t('message.moved', {
          title: message.title,
          folder: message.folder === '' ? t('file.top') : message.folder.replaceAll('/', ' / '),
        }),
      }
    case 'notAdded':
      return {
        title: t('message.notAdded', {
          titles: message.files.map(({ title }) => title).join(', '),
        }),
        detail: [
          ...new Set(message.files.map(({ title, problem }) => t(`problem.${problem}`, { title }))),
        ].join(' '),
      }
    default:
      return { title: t(`message.${message.about}`, { title: message.title }) }
  }
}

function ToastCard({ message, onDismiss }: { message: Message; onDismiss: () => void }) {
  const { t } = useTranslation()
  const [isHeld, setHeld] = useState(false)
  const tone = toneOf(message)
  const { icon: Icon, color } = LOOKS[tone]
  const { title, detail } = wordsOf(message, t)
  const dismiss = useEffectEvent(onDismiss)

  useEffect(() => {
    if (tone !== 'done' || isHeld) return
    const timer = setTimeout(() => {
      dismiss()
    }, LONG_ENOUGH_TO_READ)
    return () => {
      clearTimeout(timer)
    }
  }, [tone, isHeld])

  return (
    <li
      data-tone={tone}
      className="bg-popover text-popover-foreground pointer-events-auto flex items-start gap-3 rounded-md border p-3 text-sm shadow-lg transition duration-200 motion-reduce:transition-none starting:translate-y-2 starting:opacity-0"
      onPointerEnter={() => {
        setHeld(true)
      }}
      onPointerLeave={() => {
        setHeld(false)
      }}
      onFocus={() => {
        setHeld(true)
      }}
      onBlur={() => {
        setHeld(false)
      }}
    >
      <Icon aria-hidden className={`mt-1 size-4 shrink-0 ${color}`} />
      <div className="max-h-48 min-w-0 flex-1 overflow-y-auto py-0.5 wrap-anywhere">
        <p>{title}</p>
        {detail === undefined ? null : <p className="text-muted-foreground mt-1">{detail}</p>}
      </div>
      <IconButton label={t('message.dismiss')} onClick={onDismiss}>
        <X aria-hidden />
      </IconButton>
    </li>
  )
}

export function Toasts({
  toasts,
  onDismiss,
}: {
  toasts: readonly Toast[]
  onDismiss: (id: number) => void
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      onPointerDown={(event) => {
        event.stopPropagation()
      }}
      className="pointer-events-none fixed right-5 bottom-5 z-50 w-[min(24rem,90vw)]"
    >
      <ul className="flex flex-col gap-2">
        {toasts.map(({ id, message }) => (
          <ToastCard
            key={id}
            message={message}
            onDismiss={() => {
              onDismiss(id)
            }}
          />
        ))}
      </ul>
    </div>
  )
}
