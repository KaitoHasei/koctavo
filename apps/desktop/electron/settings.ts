import { readFile, rename, writeFile } from 'node:fs/promises'

import type { Language, Theme } from '../src/shared/bridge.ts'
import { isFontName } from './font-names.ts'
import { patiently } from './files.ts'
import { codeOf } from './refusal.ts'
import { placeKept, type WindowPlace } from './window-place.ts'

export interface Kept {
  readonly vault: string | null
  readonly vaults: readonly string[]
  readonly theme: Theme
  readonly language: Language
  readonly font: string
  readonly window: WindowPlace | null
}

const THEMES: readonly unknown[] = ['system', 'light', 'dark'] satisfies Theme[]
const LANGUAGES: readonly unknown[] = ['vi', 'en'] satisfies Language[]

export const isTheme = (value: unknown): value is Theme => THEMES.includes(value)
export const isLanguage = (value: unknown): value is Language => LANGUAGES.includes(value)

function vaultsIn(value: unknown, last: string | null): string[] {
  const listed = Array.isArray(value) ? value.filter((one) => typeof one === 'string') : []
  return [...new Set(last === null ? listed : [...listed, last])]
}

function parsed(text: string): Record<string, unknown> {
  try {
    const read: unknown = JSON.parse(text)
    return typeof read === 'object' && read ? (read as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function keptIn(text: string): Kept {
  const kept = parsed(text)
  const vault = typeof kept.vault === 'string' ? kept.vault : null
  return {
    vault,
    vaults: vaultsIn(kept.vaults, vault),
    theme: isTheme(kept.theme) ? kept.theme : 'system',
    language: isLanguage(kept.language) ? kept.language : 'vi',
    font: isFontName(kept.font) ? kept.font : '',
    window: placeKept(kept.window),
  }
}

export class Settings {
  readonly #file: string
  #last: Promise<unknown> = Promise.resolve()

  constructor(file: string) {
    this.#file = file
  }

  async read(): Promise<Kept> {
    await this.#last
    return this.#read().catch(() => keptIn(''))
  }

  keep(change: (kept: Kept) => Partial<Kept>): Promise<void> {
    const kept = this.#last
      .then(async () => {
        const before = await this.#read()
        await this.#write({ ...before, ...change(before) })
      })
      .catch(() => undefined)
    this.#last = kept
    return kept
  }

  async #write(all: Kept): Promise<void> {
    const beside = `${this.#file}.tmp`
    await writeFile(beside, JSON.stringify(all), { flush: true })
    await patiently(() => rename(beside, this.#file))
  }

  async #read(): Promise<Kept> {
    const text = await patiently(() => readFile(this.#file, 'utf8')).catch((error: unknown) => {
      if (codeOf(error) === 'ENOENT') return ''
      throw error
    })
    return keptIn(text)
  }
}
