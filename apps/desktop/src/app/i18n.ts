import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

import type { Language } from '../shared/bridge'
import { en } from './locales/en'
import { vi } from './locales/vi'

export async function startLanguage(language: Language): Promise<void> {
  await i18next.use(initReactI18next).init({
    resources: { en: { translation: en }, vi: { translation: vi } },
    lng: language,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  })
  document.documentElement.lang = i18next.language
}

export async function changeLanguage(language: Language): Promise<void> {
  await i18next.changeLanguage(language)
  document.documentElement.lang = language
}

export const languageOf = (code: string): Language => (code === 'en' ? 'en' : 'vi')
