import type { EditorView } from '@codemirror/view'
import { repositionTooltips } from '@codemirror/view'
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Strikethrough,
  Underline,
  Unlink,
} from 'lucide-react'
import { type ComponentProps, Fragment, type ReactNode, useEffect, useRef, useState } from 'react'

import { webAddress } from '../../shared/web-links'
import { type Offered, setLink, toggle } from './formats'
import { type LineKind, toggleLines } from './line-kinds'
import type { Format } from './spans'
import type { BarLabels, Named } from './surroundings'

const FORMATS: readonly (readonly [Format, typeof Bold])[] = [
  ['bold', Bold],
  ['italic', Italic],
  ['underline', Underline],
  ['strike', Strikethrough],
  ['code', Code],
]

const HEADINGS: readonly (readonly [LineKind, typeof Bold])[] = [
  ['heading1', Heading1],
  ['heading2', Heading2],
  ['heading3', Heading3],
]
const LISTS: readonly (readonly [LineKind, typeof Bold])[] = [
  ['bullets', List],
  ['numbers', ListOrdered],
  ['tasks', ListTodo],
]

interface BarButtonProps extends ComponentProps<'button'> {
  readonly named: Named
  readonly children: ReactNode
}

function BarButton({ named: { label, shortcut }, children, ...rest }: BarButtonProps) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className="hover:bg-input/60 aria-pressed:bg-primary aria-pressed:text-primary-foreground rounded-sm p-1.5 disabled:pointer-events-none disabled:opacity-40 [&>svg]:size-4"
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      {...rest}
    >
      {children}
    </button>
  )
}

interface LinkFieldProps {
  readonly address: string | null
  readonly labels: BarLabels
  readonly onAddress: (address: string) => void
  readonly onLeave: (isBackToWords: boolean) => void
}

function LinkField({ address, labels, onAddress, onLeave }: LinkFieldProps) {
  const [typed, setTyped] = useState(address ?? '')
  const [isRefused, setRefused] = useState(false)
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [])

  const apply = () => {
    if (typed === address) {
      onLeave(true)
      return
    }
    const wanted = typed.trim() === '' ? '' : webAddress(typed)
    if (wanted === null) setRefused(true)
    else onAddress(wanted)
  }
  return (
    <>
      <input
        ref={field}
        aria-label={labels.address}
        aria-invalid={isRefused}
        placeholder={labels.address}
        title={isRefused ? labels.refused : labels.address}
        value={typed}
        spellCheck={false}
        className="aria-invalid:text-destructive placeholder:text-muted-foreground h-7 w-60 bg-transparent px-2 text-sm outline-none"
        onChange={(event) => {
          setTyped(event.target.value)
          setRefused(false)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') apply()
          else if (event.key === 'Escape') onLeave(true)
          else return
          event.preventDefault()
          event.stopPropagation()
        }}
        onBlur={() => {
          onLeave(false)
        }}
      />
      {isRefused ? (
        <span role="alert" className="text-destructive pr-2 text-sm">
          {labels.refused}
        </span>
      ) : null}
      {address === null ? null : (
        <BarButton
          named={labels.unlink}
          onClick={() => {
            onAddress('')
          }}
        >
          <Unlink aria-hidden />
        </BarButton>
      )}
    </>
  )
}

interface SelectionBarProps {
  readonly view: EditorView
  readonly offered: Offered
  readonly lineKind: LineKind | null
  readonly isLinking: boolean
  readonly labels: BarLabels
  readonly onLink: () => void
  readonly onLeave: (isBackToWords: boolean) => void
}

export function SelectionBar(props: SelectionBarProps) {
  const { view, offered, lineKind, isLinking, labels, onLink, onLeave } = props

  useEffect(() => {
    repositionTooltips(view)
  }, [view, isLinking])

  return (
    <div role="toolbar" aria-label={labels.bar} className="flex h-9 items-center gap-0.5 px-1">
      {isLinking ? (
        <LinkField
          address={offered.address}
          labels={labels}
          onAddress={(address) => {
            onLeave(true)
            setLink(view, address)
          }}
          onLeave={onLeave}
        />
      ) : (
        <>
          {FORMATS.map(([format, Icon]) => (
            <BarButton
              key={format}
              named={labels[format]}
              aria-pressed={offered.on.has(format)}
              onClick={() => toggle(format)(view)}
            >
              <Icon aria-hidden />
            </BarButton>
          ))}
          <BarButton
            named={labels.link}
            aria-pressed={offered.address !== null}
            disabled={!offered.canLink}
            onClick={onLink}
          >
            <Link2 aria-hidden />
          </BarButton>
          {[HEADINGS, LISTS].map((group) => (
            <Fragment key={group[0]?.[0]}>
              <span aria-hidden className="bg-border mx-1 h-5 w-px shrink-0" />
              {group.map(([kind, Icon]) => (
                <BarButton
                  key={kind}
                  named={labels[kind]}
                  aria-pressed={lineKind === kind}
                  onClick={() => toggleLines(kind)(view)}
                >
                  <Icon aria-hidden />
                </BarButton>
              ))}
            </Fragment>
          ))}
        </>
      )}
    </div>
  )
}
