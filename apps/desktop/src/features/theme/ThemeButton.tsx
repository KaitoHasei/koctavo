import { Monitor, Moon, Sun } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useTranslation } from 'react-i18next'

import type { Theme } from '../../shared/bridge'
import { IconButton } from '../../shared/ui/IconButton'
import { MENU, MENU_ITEM } from '../../shared/ui/menu'

const ICONS = { light: Sun, dark: Moon, system: Monitor }
const THEMES = ['light', 'dark', 'system'] as const

export function ThemeButton({
  theme,
  onChoose,
}: {
  theme: Theme
  onChoose: (theme: Theme) => void
}) {
  const { t } = useTranslation()
  const Current = ICONS[theme]
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <IconButton label={t('theme.change')}>
          <Current aria-hidden />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" className={MENU}>
          <DropdownMenu.RadioGroup value={theme}>
            {THEMES.map((one) => {
              const Icon = ICONS[one]
              return (
                <DropdownMenu.RadioItem
                  key={one}
                  value={one}
                  className={`${MENU_ITEM} data-[state=checked]:font-semibold`}
                  onSelect={() => {
                    onChoose(one)
                  }}
                >
                  <Icon aria-hidden />
                  {t(`theme.${one}`)}
                </DropdownMenu.RadioItem>
              )
            })}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
