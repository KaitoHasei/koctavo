import type { Alignment, TableAction } from '@app/core'
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Check,
  Trash2,
} from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { type ComponentType, useState } from 'react'

import { MENU, MENU_ITEM } from '../../shared/ui/menu'
import type { TableLabels, TableMenuRequest } from './surroundings'

interface TableMenuProps {
  readonly request: TableMenuRequest
  readonly labels: TableLabels
  readonly onClosed: () => void
}

type Item = readonly [TableAction, ComponentType<{ 'aria-hidden': true }>]

const ADDING: readonly Item[] = [
  ['rowAbove', ArrowUpToLine],
  ['rowBelow', ArrowDownToLine],
  ['columnLeft', ArrowLeftToLine],
  ['columnRight', ArrowRightToLine],
]
const ALIGNING: readonly (readonly [TableAction, Alignment])[] = [
  ['alignLeft', 'left'],
  ['alignCenter', 'center'],
  ['alignRight', 'right'],
]
const DELETING: readonly Item[] = [
  ['deleteRow', Trash2],
  ['deleteColumn', Trash2],
  ['deleteTable', Trash2],
]
const ITEM = `${MENU_ITEM} data-disabled:opacity-50`

export function TableMenu({ request, labels, onClosed }: TableMenuProps) {
  const [isOpen, setIsOpen] = useState(true)
  const { at, alignment, can, run, close } = request
  const itemsOf = (items: readonly Item[], className = '') =>
    items.map(([action, Icon]) => (
      <DropdownMenu.Item
        key={action}
        className={`${ITEM} ${className}`}
        disabled={!can(action)}
        onSelect={() => {
          run(action)
        }}
      >
        <Icon aria-hidden />
        {labels[action]}
      </DropdownMenu.Item>
    ))
  return (
    <DropdownMenu.Root open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenu.Trigger asChild>
        <span aria-hidden className="fixed size-0" style={{ left: at.x, top: at.y }} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          aria-label={labels.menu}
          aria-labelledby={undefined}
          className={MENU}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            close()
            onClosed()
          }}
        >
          {itemsOf(ADDING)}
          <DropdownMenu.Separator className="bg-border my-1 h-px" />
          <DropdownMenu.RadioGroup value={alignment}>
            {ALIGNING.map(([action, value]) => (
              <DropdownMenu.RadioItem
                key={action}
                value={value}
                className={`${MENU_ITEM} pl-9 data-[state=checked]:pl-3`}
                onSelect={() => {
                  run(action)
                }}
              >
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden className="size-4" />
                </DropdownMenu.ItemIndicator>
                {labels[action]}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="bg-border my-1 h-px" />
          {itemsOf(DELETING, 'text-destructive')}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
