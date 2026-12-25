import { titleOf } from '@app/core'
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { Problem } from '../shared/bridge'
import { startNaming } from './focus'

interface NoteTitleProps {
  readonly path: string
  readonly field: RefObject<HTMLInputElement | null>
  readonly startsSelected: boolean
  readonly onRename: (title: string) => Promise<Problem | null>
  readonly onDone: () => void
}

export function NoteTitle({ path, field, startsSelected, onRename, onDone }: NoteTitleProps) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState<string | null>(null)
  const shown = typed ?? titleOf(path)
  const [problem, setProblem] = useState<Problem | null>(null)
  const isLeaving = useRef(false)

  useEffect(() => {
    if (startsSelected) startNaming(field.current)
  }, [startsSelected, field])

  const rename = async () => {
    const wanted = shown.trim()
    const refused = wanted === titleOf(path) ? null : await onRename(wanted)
    setProblem(refused)
    if (refused === null) setTyped((now) => (now === typed ? null : now))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      onDone()
    } else if (event.key === 'Escape') {
      isLeaving.current = true
      setTyped(null)
      setProblem(null)
      onDone()
    }
  }

  return (
    <div className="mb-4">
      <input
        ref={field}
        data-title
        aria-label={t('note.title')}
        aria-invalid={problem !== null}
        value={shown}
        spellCheck={false}
        onChange={(event) => {
          setTyped(event.target.value)
        }}
        onBlur={() => {
          if (!isLeaving.current) void rename()
          isLeaving.current = false
        }}
        onKeyDown={onKeyDown}
        className="w-full bg-transparent text-3xl font-semibold outline-none"
      />
      {problem === null ? null : (
        <p role="alert" className="text-destructive mt-1 text-sm">
          {t(`problem.${problem}`, { title: shown })}
        </p>
      )}
    </div>
  )
}
