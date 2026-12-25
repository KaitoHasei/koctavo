import { mkdir } from 'node:fs/promises'
import { basename, join } from 'node:path'

import { folded, nameProblem } from '@app/core'

import type { KnownVault, Language, Theme } from '../src/shared/bridge.ts'
import { Refusal } from './refusal.ts'
import { Settings } from './settings.ts'
import { Vault } from './vault.ts'
import { watchVault } from './watch.ts'
import type { WindowPlace } from './window-place.ts'

interface Surroundings {
  readonly stateFile: string
  readonly chooseFolder: () => Promise<string | null>
  readonly discardFile: (path: string) => Promise<void>
  readonly announce: (paths: string[]) => void
  readonly applyTheme: (theme: Theme) => void
  readonly copyText: (text: string) => void
  readonly listFonts: () => Promise<string[]>
}

const isSame = (one: string) => (other: string) => folded(one) === folded(other)

export class Session {
  readonly #around: Surroundings
  readonly #settings: Settings
  #vault: Vault | null = null
  #root: string | null = null
  #stopWatching: (() => void) | null = null

  constructor(around: Surroundings) {
    this.#around = around
    this.#settings = new Settings(around.stateFile)
  }

  get vault(): Vault | null {
    return this.#vault
  }

  async openLast(): Promise<Vault | null> {
    const { vault: root } = await this.#settings.read()
    return root === null ? null : this.#open(root).catch(() => null)
  }

  async choose(): Promise<Vault | null> {
    const root = await this.#around.chooseFolder()
    if (root === null) return this.#vault
    return this.#openAndKeep(root)
  }

  async create(name: string): Promise<Vault | null> {
    if (nameProblem(name) !== null) throw new Refusal('name')
    const place = await this.#around.chooseFolder()
    if (place === null) return this.#vault
    const root = join(place, name)
    await mkdir(root)
    return this.#openAndKeep(root)
  }

  async vaults(): Promise<KnownVault[]> {
    const { vaults } = await this.#settings.read()
    return vaults.map((path) => ({
      path,
      name: basename(path) || path,
      isOpen: this.#isOpen(path),
    }))
  }

  async switchTo(path: string): Promise<Vault> {
    const { vaults } = await this.#settings.read()
    if (!vaults.includes(path)) throw new Refusal('gone')
    if (this.#vault && this.#isOpen(path)) return this.#vault
    return this.#openAndKeep(path)
  }

  async forget(path: string): Promise<void> {
    if (this.#isOpen(path)) await this.#closeVault()
    await this.#settings.keep(({ vault, vaults }) => ({
      vault: vault !== null && isSame(path)(vault) ? null : vault,
      vaults: vaults.filter((one) => !isSame(path)(one)),
    }))
  }

  async theme(): Promise<Theme> {
    return (await this.#settings.read()).theme
  }

  async setTheme(theme: Theme): Promise<void> {
    this.#around.applyTheme(theme)
    await this.#settings.keep(() => ({ theme }))
  }

  async language(): Promise<Language> {
    return (await this.#settings.read()).language
  }

  setLanguage(language: Language): Promise<void> {
    return this.#settings.keep(() => ({ language }))
  }

  async font(): Promise<string> {
    return (await this.#settings.read()).font
  }

  setFont(font: string): Promise<void> {
    return this.#settings.keep(() => ({ font }))
  }

  fonts(): Promise<string[]> {
    return this.#around.listFonts()
  }

  async windowPlace(): Promise<WindowPlace | null> {
    return (await this.#settings.read()).window
  }

  keepWindowPlace(window: WindowPlace): Promise<void> {
    return this.#settings.keep(() => ({ window }))
  }

  copy(text: string): void {
    this.#around.copyText(text)
  }

  async lookAgain(): Promise<void> {
    const changed = await this.#vault?.refresh().catch(() => [])
    if (changed && changed.length > 0) this.#around.announce(changed)
  }

  close(): void {
    this.#stopWatching?.()
  }

  #isOpen(path: string): boolean {
    return this.#root !== null && isSame(path)(this.#root)
  }

  async #closeVault(): Promise<void> {
    await this.#vault?.settled()
    this.close()
    this.#stopWatching = null
    this.#vault = null
    this.#root = null
  }

  async #openAndKeep(root: string): Promise<Vault> {
    const vault = await this.#open(root)
    await this.#settings.keep(({ vaults }) => {
      const known = vaults.find(isSame(root))
      return known === undefined ? { vault: root, vaults: [...vaults, root] } : { vault: known }
    })
    return vault
  }

  async #open(root: string): Promise<Vault> {
    const vault = await Vault.open(root, this.#around.discardFile)
    await this.#vault?.settled()
    this.#stopWatching?.()
    this.#vault = vault
    this.#root = root
    this.#stopWatching = watchVault(root, vault, this.#around.announce)
    return vault
  }
}
