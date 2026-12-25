import { BookOpen, ChevronsUpDown, Monitor, Moon, Palette, Settings, Sun, X } from 'lucide-react'
import { Dialog, DropdownMenu, Tabs } from 'radix-ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { Language, Theme } from '../../shared/bridge'
import { Button } from '../../shared/ui/Button'
import { IconButton } from '../../shared/ui/IconButton'
import { MENU, MENU_ITEM } from '../../shared/ui/menu'
import { SettingCard, SettingRow } from '../../shared/ui/SettingRows'
import { FontChoice, type FontChoiceProps } from './FontChoice'

interface SettingsDialogProps extends FontChoiceProps {
  readonly theme: Theme
  readonly language: Language
  readonly vaults: ReactNode
  readonly onTheme: (theme: Theme) => void
  readonly onLanguage: (language: Language) => void
  readonly onClose: () => void
}

const SECTIONS = [
  { name: 'general', icon: Settings },
  { name: 'appearance', icon: Palette },
  { name: 'vaults', icon: BookOpen },
] as const
const THEMES = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
] as const
const LANGUAGES = ['vi', 'en'] as const

function LanguageMenu({
  language,
  onLanguage,
}: Pick<SettingsDialogProps, 'language' | 'onLanguage'>) {
  const { t } = useTranslation()
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button aria-label={`${t('settings.language')}: ${t(`settings.${language}`)}`}>
          {t(`settings.${language}`)}
          <ChevronsUpDown aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className={MENU}>
          <DropdownMenu.RadioGroup value={language}>
            {LANGUAGES.map((one) => (
              <DropdownMenu.RadioItem
                key={one}
                value={one}
                className={`${MENU_ITEM} data-[state=checked]:font-semibold`}
                onSelect={() => {
                  onLanguage(one)
                }}
              >
                {t(`settings.${one}`)}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function ThemeChoice({ theme, onTheme }: Pick<SettingsDialogProps, 'theme' | 'onTheme'>) {
  const { t } = useTranslation()
  return (
    <div
      role="radiogroup"
      aria-label={t('theme.change')}
      className="bg-background border-input flex rounded-md border p-0.5"
    >
      {THEMES.map(({ value, icon: Icon }) => (
        <label
          key={value}
          className="text-muted-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-ring flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
        >
          <input
            type="radio"
            name="theme"
            value={value}
            checked={value === theme}
            onChange={() => {
              onTheme(value)
            }}
            className="sr-only"
          />
          <Icon aria-hidden className="size-4 shrink-0" />
          {t(`theme.${value}`)}
        </label>
      ))}
    </div>
  )
}

export function SettingsDialog(props: SettingsDialogProps) {
  const { font, fonts, onFont, theme, language, vaults, onTheme, onLanguage, onClose } = props
  const { t } = useTranslation()
  const pages = {
    general: (
      <SettingCard>
        <SettingRow title={t('settings.language')} description={t('settings.languageExplain')}>
          <LanguageMenu language={language} onLanguage={onLanguage} />
        </SettingRow>
      </SettingCard>
    ),
    appearance: (
      <SettingCard>
        <SettingRow title={t('theme.change')} description={t('settings.themeExplain')}>
          <ThemeChoice theme={theme} onTheme={onTheme} />
        </SettingRow>
        <SettingRow title={t('settings.font')} description={t('settings.fontExplain')}>
          <FontChoice font={font} fonts={fonts} onFont={onFont} />
        </SettingRow>
      </SettingCard>
    ),
    vaults,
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
        <Dialog.Content
          aria-describedby={undefined}
          className="bg-popover text-popover-foreground fixed top-1/2 left-1/2 h-[min(34rem,85vh)] w-[min(54rem,92vw)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-lg border"
        >
          <Tabs.Root defaultValue="general" orientation="vertical" className="flex h-full">
            <div className="bg-sidebar flex w-48 shrink-0 flex-col gap-3 border-r p-3">
              <Dialog.Title className="px-2 pt-1 font-semibold">{t('settings.title')}</Dialog.Title>
              <Tabs.List aria-label={t('settings.title')} className="flex flex-col gap-0.5">
                {SECTIONS.map(({ name, icon: Icon }) => (
                  <Tabs.Trigger
                    key={name}
                    value={name}
                    className="text-muted-foreground hover:bg-card data-[state=active]:bg-card data-[state=active]:text-foreground focus-visible:outline-ring flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm focus-visible:outline-2 data-[state=active]:font-semibold"
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {t(`settings.${name}`)}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
            </div>
            <div className="min-w-0 flex-1 overflow-y-auto p-6">
              {SECTIONS.map(({ name }) => (
                <Tabs.Content key={name} value={name} tabIndex={-1} className="outline-none">
                  <h3 className="mb-4 pr-10 text-lg font-semibold">{t(`settings.${name}`)}</h3>
                  {pages[name]}
                </Tabs.Content>
              ))}
            </div>
          </Tabs.Root>
          <div className="absolute top-4 right-4">
            <IconButton label={t('settings.close')} onClick={onClose}>
              <X aria-hidden />
            </IconButton>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
