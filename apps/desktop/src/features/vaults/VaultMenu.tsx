import {
  BookOpen,
  BookPlus,
  Check,
  ChevronRight,
  ChevronsUpDown,
  FolderPlus,
  ListX,
} from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useTranslation } from 'react-i18next'

import type { KnownVault } from '../../shared/bridge'
import { MENU, MENU_ITEM } from '../../shared/ui/menu'

interface VaultMenuProps {
  readonly name: string
  readonly vaults: readonly KnownVault[]
  readonly onOpen: (vault: KnownVault) => void
  readonly onCreate: () => void
  readonly onAdd: () => void
  readonly onForget: (vault: KnownVault) => void
}

const LIST =
  'max-h-(--radix-dropdown-menu-content-available-height) max-w-[min(26rem,90vw)] overflow-y-auto'

function Named({ vault }: { vault: KnownVault }) {
  return (
    <span className="min-w-0">
      <span className="block truncate">{vault.name}</span>
      <span aria-hidden className="block truncate text-xs opacity-75">
        {vault.path}
      </span>
    </span>
  )
}

export function VaultMenu({ name, vaults, onOpen, onCreate, onAdd, onForget }: VaultMenuProps) {
  const { t } = useTranslation()
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        title={t('vault.change')}
        className="text-muted-foreground hover:bg-card focus-visible:outline-ring flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm focus-visible:outline-2"
      >
        <BookOpen aria-hidden className="size-4 shrink-0" />
        <span className="mr-auto truncate">{name}</span>
        <span className="sr-only">{t('vault.change')}</span>
        <ChevronsUpDown aria-hidden className="size-3.5 shrink-0" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" className={`${MENU} ${LIST}`}>
          <DropdownMenu.RadioGroup value={vaults.find(({ isOpen }) => isOpen)?.path ?? ''}>
            {vaults.map((vault) => (
              <DropdownMenu.RadioItem
                key={vault.path}
                value={vault.path}
                title={vault.path}
                className={MENU_ITEM}
                onSelect={() => {
                  if (!vault.isOpen) onOpen(vault)
                }}
              >
                {vault.isOpen ? <Check aria-hidden /> : <span className="size-4 shrink-0" />}
                <Named vault={vault} />
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="bg-border my-1 h-px" />
          <DropdownMenu.Item className={MENU_ITEM} onSelect={onCreate}>
            <BookPlus aria-hidden />
            {t('vault.create')}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={MENU_ITEM} onSelect={onAdd}>
            <FolderPlus aria-hidden />
            {t('vault.add')}
          </DropdownMenu.Item>
          {vaults.length === 0 ? null : (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger className={MENU_ITEM}>
                <ListX aria-hidden />
                <span className="mr-auto">{t('vault.forget')}</span>
                <ChevronRight aria-hidden />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent className={`${MENU} ${LIST}`}>
                  {vaults.map((vault) => (
                    <DropdownMenu.Item
                      key={vault.path}
                      title={vault.path}
                      className={MENU_ITEM}
                      onSelect={() => {
                        onForget(vault)
                      }}
                    >
                      <Named vault={vault} />
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
