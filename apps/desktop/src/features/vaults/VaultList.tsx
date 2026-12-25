import { BookOpen, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { KnownVault } from '../../shared/bridge'
import { IconButton } from '../../shared/ui/IconButton'

export function VaultList({
  vaults,
  onOpen,
  onForget,
}: {
  vaults: readonly KnownVault[]
  onOpen: (vault: KnownVault) => void
  onForget: (vault: KnownVault) => void
}) {
  const { t } = useTranslation()
  if (vaults.length === 0) return null
  return (
    <section aria-labelledby="known-vaults" className="w-full max-w-md">
      <h2 id="known-vaults" className="text-muted-foreground mb-2 text-sm font-semibold">
        {t('vault.known')}
      </h2>
      <ul className="max-h-60 overflow-y-auto">
        {vaults.map((vault) => (
          <li key={vault.path} className="flex items-center gap-1">
            <button
              type="button"
              className="hover:bg-muted focus-visible:outline-ring flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2"
              onClick={() => {
                onOpen(vault)
              }}
            >
              <BookOpen aria-hidden className="text-muted-foreground size-4 shrink-0" />
              <span className="shrink-0">{vault.name}</span>
              <span className="text-muted-foreground truncate">{vault.path}</span>
            </button>
            <IconButton
              label={t('vault.forgetOne', { name: vault.name })}
              onClick={() => {
                onForget(vault)
              }}
            >
              <X aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
