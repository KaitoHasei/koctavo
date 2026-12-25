import { folderOf, freeTitle, isTooLarge, titleOf } from '@app/core'
import { createStore, type StoreApi } from 'zustand/vanilla'

import type { Bridge, Listing } from '../../shared/bridge'
import { orDisk } from './answers'
import type { Message } from './messages'
import { isDirty, meeting, type OpenNote, type Start, taking } from './open-note'
import { type Kind, neighbourOf, type Tab, tabAfter } from './tabs'

const PAUSE_BEFORE_SAVING = 400
const LONGEST_UNSAVED = 2000

export interface SideState {
  readonly tabs: readonly Tab[]
  readonly active: number | null
  readonly note: OpenNote | null
  readonly picture: string | null
  readonly isGraph: boolean
  readonly linksHere: readonly string[]
}

export interface Around {
  readonly bridge: Bridge
  readonly next: <T>(work: () => Promise<T>) => Promise<T>
  readonly newId: () => number
  readonly vault: () => Listing | null
  readonly list: () => Promise<void>
  readonly tell: (message: Message) => void
  readonly opened: (path: string | null, startsAt: Start) => void
  readonly saved: () => void
}

const NOTHING: Omit<SideState, 'tabs'> = {
  active: null,
  note: null,
  picture: null,
  isGraph: false,
  linksHere: [],
}

export class Side {
  readonly id: number
  readonly store: StoreApi<SideState>
  readonly #around: Around
  #timer: ReturnType<typeof setTimeout> | undefined
  #unsavedSince: number | null = null
  #saving: Promise<boolean> | null = null
  #isTitleRefused = false

  constructor(around: Around) {
    this.#around = around
    this.id = around.newId()
    this.store = createStore<SideState>(() => ({ ...NOTHING, tabs: [] }))
  }

  get now(): SideState {
    return this.store.getState()
  }

  edit(text: string): void {
    this.#change((note) => ({ ...note, text }))
    clearTimeout(this.#timer)
    this.#unsavedSince ??= Date.now()
    const left = this.#unsavedSince + LONGEST_UNSAVED - Date.now()
    this.#timer = setTimeout(
      () => void this.save(),
      Math.max(0, Math.min(PAUSE_BEFORE_SAVING, left)),
    )
  }

  save(): Promise<boolean> {
    clearTimeout(this.#timer)
    this.#unsavedSince = null
    this.#saving ??= this.#saveAll().finally(() => {
      this.#saving = null
    })
    return this.#saving
  }

  keepMine(): Promise<boolean> {
    this.#change((note) =>
      note.trouble?.kind === 'changed'
        ? {
            ...note,
            saved: note.trouble.theirs.text,
            version: note.trouble.theirs.version,
            trouble: null,
          }
        : note,
    )
    return this.save()
  }

  takeTheirs(): void {
    this.#change((note) =>
      note.trouble?.kind === 'changed' ? taking(note, note.trouble.theirs) : note,
    )
  }

  keepBoth(nameOfMine: (title: string) => string): Promise<boolean> {
    return this.#around.next(async () => {
      const { note } = this.now
      if (note?.trouble?.kind !== 'changed') return false
      const { path, text } = note
      const title = this.#freeTitle(nameOfMine(titleOf(path)), folderOf(path))
      const created = await orDisk(this.#around.bridge.create(folderOf(path), title, text))
      if (!created.ok) {
        this.#around.tell({ about: 'problem', problem: created.problem, title })
        return false
      }
      if (this.now.note?.text === text) this.takeTheirs()
      await this.#around.list()
      return true
    })
  }

  recreate(): Promise<boolean> {
    return this.#around.next(async () => {
      const { bridge, list, tell, vault } = this.#around
      const { note } = this.now
      if (!note) return false
      const { path, text } = note
      const isThere = vault()?.folders.includes(folderOf(path))
      const folder = isThere ? folderOf(path) : ''
      const free = () => this.#freeTitle(titleOf(path), folder)
      let title = isThere ? titleOf(path) : free()
      let created = await orDisk(bridge.create(folder, title, text))
      if (!created.ok && created.problem === 'taken') {
        if (await this.save()) return true
        if (this.now.note?.trouble?.kind !== 'gone') return false
        await list()
        title = free()
        created = await orDisk(bridge.create(folder, title, text))
      }
      if (!created.ok) {
        tell({ about: 'problem', problem: created.problem, title })
        return false
      }
      const read = await orDisk(bridge.read(created.value.path))
      if (!read.ok) return false
      this.store.setState(({ tabs, active }) => ({
        tabs: tabs.map((tab) => (tab.id === active ? { ...tab, path: created.value.path } : tab)),
      }))
      this.#change((current) => ({
        ...current,
        path: created.value.path,
        saved: read.value.text,
        version: read.value.version,
        trouble: null,
      }))
      await list()
      return this.save()
    })
  }

  giveUp(): Promise<void> {
    clearTimeout(this.#timer)
    const { active } = this.now
    this.store.setState({ note: null, linksHere: [] })
    return this.#around.next(() => this.removeTab(active))
  }

  async addPicture(picture: Blob): Promise<string | null> {
    const { bridge, list, tell } = this.#around
    const { note } = this.now
    if (!note) return null
    const title = titleOf(note.path)
    if (isTooLarge(picture.size)) {
      tell({ about: 'problem', problem: 'too-large', title })
      return null
    }
    const bytes = new Uint8Array(await picture.arrayBuffer())
    const saved = await orDisk(bridge.savePicture(note.path, bytes))
    if (saved.ok) {
      await list()
      return saved.value.name
    }
    tell({ about: 'problem', problem: saved.problem, title })
    return null
  }

  tabOf(kind: Kind, path: string): Tab | null {
    return this.now.tabs.find((tab) => tab.kind === kind && tab.path === path) ?? null
  }

  take(taken: readonly Tab[]): void {
    this.store.setState(({ tabs }) => ({ tabs: [...tabs, ...taken] }))
  }

  refuseTitle(isRefused: boolean): void {
    this.#isTitleRefused = isRefused
  }

  async mayLeave(): Promise<boolean> {
    return !this.#staysForTitle() && (await this.save())
  }

  showTab(tab: Tab | null): Promise<boolean> {
    if (tab === null || this.#staysForTitle()) return Promise.resolve(false)
    return this.show(tab)
  }

  showNextTab(by: 1 | -1): Promise<boolean> {
    return this.showTab(tabAfter(this.now.tabs, this.now.active, by))
  }

  show({ kind, path }: Pick<Tab, 'kind' | 'path'>, startsAt: Start = 'text'): Promise<boolean> {
    return kind === 'note' ? this.#open(path, startsAt) : this.#leaveFor(kind, path, startsAt)
  }

  async removeTab(id: number | null, startsAt: Start = 'text'): Promise<void> {
    const { tabs, active } = this.now
    const left = tabs.filter((tab) => tab.id !== id)
    this.store.setState({ tabs: left })
    if (id === null || id !== active) return
    this.store.setState(NOTHING)
    await this.#showNeighbour(tabs, id, startsAt)
  }

  async tidyTabs(): Promise<void> {
    const { tabs, active, note } = this.now
    const vault = this.#around.vault()
    const isThere = ({ kind, path }: Tab) => {
      if (kind === 'picture') return vault?.pictures.includes(path) === true
      return kind === 'graph' || note?.path === path || vault?.notes.includes(path) === true
    }
    const left = tabs.filter(isThere)
    if (left.length === tabs.length) return
    const isActiveLeft = left.some(({ id }) => id === active)
    this.store.setState({ tabs: left, active: isActiveLeft ? active : null })
    if (!isActiveLeft) await this.#showNeighbour(tabs, active, 'nowhere', isThere)
  }

  empty(): void {
    this.store.setState({ ...NOTHING, tabs: [] })
  }

  listed(vault: Listing | null): void {
    const { picture } = this.now
    if (picture !== null && !vault?.pictures.includes(picture))
      this.store.setState({ picture: null })
  }

  followMove(moved: (path: string) => string): void {
    this.#change((note) => ({ ...note, path: moved(note.path) }))
    this.store.setState(({ picture, tabs }) => ({
      tabs: tabs.map((tab) => ({ ...tab, path: moved(tab.path) })),
      picture: picture === null ? null : moved(picture),
    }))
  }

  closeGone(): void {
    if (isDirty(this.now.note)) this.#change((note) => ({ ...note, trouble: { kind: 'gone' } }))
    else this.store.setState({ note: null, linksHere: [] })
  }

  async lookAgain(meet = meeting): Promise<void> {
    const path = this.now.note?.path
    if (path === undefined) return
    await this.#saving
    await this.#compare(path, meet)
    if (this.now.note?.trouble === null) await this.save()
  }

  async lookForLinks(): Promise<void> {
    const path = this.now.note?.path
    if (path === undefined) return
    const linksHere = await this.#around.bridge.linksTo(path).catch(() => [])
    if (this.now.note?.path === path) this.store.setState({ linksHere })
  }

  #freeTitle(wanted: string, folder: string): string {
    return freeTitle(wanted, folder, this.#around.vault()?.notes ?? [])
  }

  #staysForTitle(): boolean {
    const isRefused = this.#isTitleRefused
    this.#isTitleRefused = false
    return isRefused
  }

  #change(change: (note: OpenNote) => OpenNote): void {
    this.store.setState(({ note }) => (note ? { note: change(note) } : {}))
  }

  async #showNeighbour(
    tabs: readonly Tab[],
    id: number | null,
    startsAt: Start,
    isThere: (tab: Tab) => boolean = () => true,
  ): Promise<void> {
    const tried = new Set<number>()
    for (;;) {
      const next = neighbourOf(tabs, id, (tab) => isThere(tab) && !tried.has(tab.id))
      if (!next || (await this.show(next, startsAt))) return
      tried.add(next.id)
    }
  }

  #tabFor(kind: Kind, path: string): Pick<SideState, 'tabs' | 'active'> {
    const { tabs } = this.now
    const open = this.tabOf(kind, path)
    if (open) return { tabs, active: open.id }
    const id = this.#around.newId()
    return { tabs: [...tabs, { id, kind, path }], active: id }
  }

  async #leaveFor(kind: 'picture' | 'graph', path: string, startsAt: Start): Promise<boolean> {
    if (!(await this.save())) return false
    this.store.setState({
      ...NOTHING,
      ...this.#tabFor(kind, path),
      picture: kind === 'picture' ? path : null,
      isGraph: kind === 'graph',
    })
    this.#around.opened(null, startsAt)
    return true
  }

  async #open(path: string, startsAt: Start): Promise<boolean> {
    if (this.now.note?.path === path) return true
    const read = await orDisk(this.#around.bridge.read(path))
    if (!read.ok) {
      this.#around.tell({ about: 'problem', problem: read.problem, title: titleOf(path) })
      return false
    }
    if (!(await this.save())) return false
    const { text, version } = read.value
    this.#isTitleRefused = false
    this.#around.opened(path, startsAt)
    this.store.setState({
      ...NOTHING,
      ...this.#tabFor('note', path),
      note: {
        startsAt,
        opened: this.#around.newId(),
        path,
        text,
        saved: text,
        version,
        revision: 0,
        trouble: null,
      },
    })
    await this.lookForLinks()
    return true
  }

  async #saveAll(): Promise<boolean> {
    for (;;) {
      const { note } = this.now
      if (!isDirty(note)) return true
      const { path, text, version: base } = note
      const written = await orDisk(this.#around.bridge.write(path, text, base))
      if (written.ok) {
        const { version } = written.value
        this.#change((now) => ({ ...now, saved: text, version, trouble: null }))
        this.#around.saved()
        continue
      }
      if (written.problem === 'changed') {
        await this.#compare(path)
        if (this.now.note?.trouble === null) continue
      } else
        this.#change((now) => ({
          ...now,
          trouble: { kind: written.problem === 'gone' ? 'gone' : 'disk' },
        }))
      return false
    }
  }

  async #compare(path: string, meet = meeting): Promise<void> {
    const read = await orDisk(this.#around.bridge.read(path))
    const { note } = this.now
    if (note?.path !== path) return
    if (read.ok) {
      this.#change((now) => meet(now, read.value))
      return
    }
    if (isDirty(note)) {
      this.#change((now) => ({
        ...now,
        trouble: { kind: read.problem === 'gone' ? 'gone' : 'disk' },
      }))
      return
    }
    if (read.problem !== 'gone') return
    this.store.setState({ note: null, linksHere: [] })
    this.#around.tell({ about: 'closed', title: titleOf(path) })
  }
}
