import { BookPlus, FolderPlus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { KnownVault } from '../../shared/bridge'
import { Button } from '../../shared/ui/Button'
import { IconButton } from '../../shared/ui/IconButton'
import { SettingCard, SettingRow } from '../../shared/ui/SettingRows'

interface VaultRowsProps {
  readonly vaults: readonly KnownVault[]
  readonly onOpen: (vault: KnownVault) => void
  readonly onCreate: () => void
  readonly onAdd: () => void
  readonly onForget: (vault: KnownVault) => void
}

export function VaultRows({ vaults, onOpen, onCreate, onAdd, onForget }: VaultRowsProps) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <SettingCard>
        <SettingRow title={t('vault.create')} description={t('vault.createExplain')}>
          <Button icon={<BookPlus aria-hidden />} onClick={onCreate}>
            {t('vault.create')}
          </Button>
        </SettingRow>
        <SettingRow title={t('vault.add')} description={t('vault.addExplain')}>
          <Button icon={<FolderPlus aria-hidden />} onClick={onAdd}>
            {t('welcome.choose')}
          </Button>
        </SettingRow>
      </SettingCard>
      {vaults.length === 0 ? null : (
        <SettingCard>
          {vaults.map((vault) => (
            <SettingRow key={vault.path} title={vault.name} description={vault.path} isPath>
              {vault.isOpen ? (
                <span className="text-muted-foreground text-sm">{t('vault.isOpen')}</span>
              ) : (
                <Button
                  aria-label={t('vault.openOne', { name: vault.name })}
                  onClick={() => {
                    onOpen(vault)
                  }}
                >
                  {t('vault.open')}
                </Button>
              )}
              <IconButton
                label={t('vault.forgetOne', { name: vault.name })}
                onClick={() => {
                  onForget(vault)
                }}
              >
                <X aria-hidden />
              </IconButton>
            </SettingRow>
          ))}
        </SettingCard>
      )}
    </div>
  )
}
