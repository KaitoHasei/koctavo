import {
  folded,
  folderOf,
  foldersAbove,
  freeTitle,
  isInside,
  isNote,
  isPicture,
  isTooLarge,
  movedAlong,
  NoteIndex,
  pictureFinder,
  titleOf,
  usableName,
} from '@app/core'
import { createStore, type StoreApi } from 'zustand/vanilla'

import type {
  Answer,
  Bridge,
  Graph,
  KnownVault,
  Language,
  Listing,
  Problem,
  Renamed,
  SearchResult,
  Theme,
} from '../../shared/bridge'

import { orDisk, problemIn } from './answers'
import { doneOnly, type Message, type NotAdded, type Toast, withToast } from './messages'
import { meetingOwnRewriting, type Start } from './open-note'
import { Side } from './side'
import type { Tab } from './tabs'

export type { OpenNote } from './open-note'
export type { Side } from './side'

type Place = Pick<Tab, 'kind' | 'path'>

export interface WorkspaceState {
  readonly isReady: boolean
  readonly isChoosing: boolean
  readonly vault: Listing | null
  readonly vaults: readonly KnownVault[]
  readonly titles: NoteIndex
  readonly pictureAt: (target: string, from: string) => string | null
  readonly sides: readonly Side[]
  readonly focused: Side
  readonly unfolded: ReadonlySet<string>
  readonly theme: Theme
  readonly font: string
  readonly recent: readonly string[]
  readonly toasts: readonly Toast[]
}

function indexOf(vault: Listing | null): NoteIndex {
  const index = new NoteIndex()
  for (const path of vault?.notes ?? []) index.set(path, '')
  return index
}

function decoded(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return null
  }
}

const lastName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export class Workspace {
  readonly store: StoreApi<WorkspaceState>
  readonly #bridge: Bridge
  #told = 0
  #ids = 0
  #last: Promise<unknown> = Promise.resolve()

  constructor(bridge: Bridge) {
    this.#bridge = bridge
    const first = this.#newSide()
    this.store = createStore<WorkspaceState>(() => ({
      isReady: false,
      isChoosing: false,
      vault: null,
      vaults: [],
      titles: new NoteIndex(),
      pictureAt: () => null,
      sides: [first],
      focused: first,
      unfolded: new Set(),
      theme: 'system',
      font: '',
      recent: [],
      toasts: [],
    }))
  }

  async start(finishTyping: () => void = () => undefined): Promise<void> {
    this.#bridge.beforeClose(() => {
      finishTyping()
      return this.settle()
    })
    this.#bridge.onChange((paths) => void this.noticed(paths))
    const [vault, theme, font] = await Promise.all([
      this.#bridge.openLastVault().catch(() => null),
      this.#bridge.theme().catch(() => 'system' as const),
      this.#bridge.font().catch(() => ''),
    ])
    await this.#listVaults()
    this.#listed(vault)
    this.store.setState({ isReady: true, theme, font })
  }

  async settle(): Promise<boolean> {
    await this.#last
    return this.save()
  }

  async chooseVault(): Promise<void> {
    this.#tellProblem('', await this.#switch(() => this.#bridge.chooseVault()))
  }

  createVault(name: string): Promise<Problem | null> {
    return this.#switch(() => this.#bridge.createVault(name)).then(problemIn)
  }

  async openVault({ path, name }: KnownVault): Promise<void> {
    this.#tellProblem(name, await this.#switch(() => this.#bridge.openVault(path)))
  }

  async forgetVault({ path, name }: KnownVault): Promise<void> {
    const forgotten = await this.#switch(() => this.#bridge.forgetVault(path))
    if (forgotten.ok && forgotten.value === 'done') this.#tell({ about: 'forgotten', title: name })
    this.#tellProblem(name, forgotten)
  }

  #tellProblem(title: string, answered: Answer<unknown>): void {
    if (!answered.ok) this.#tell({ about: 'problem', problem: answered.problem, title })
  }

  #switch(ask: () => Promise<Answer<Listing | null>>): Promise<Answer<'done' | 'unsaved'>> {
    this.store.setState({ isChoosing: true })
    return this.#next<Answer<'done' | 'unsaved'>>(async () => {
      if (!(await this.save())) return { ok: true, value: 'unsaved' }
      const before = this.store.getState().vault?.id
      const chosen = await orDisk(ask())
      await this.#listVaults()
      if (!chosen.ok) return chosen
      if (chosen.value?.id === before) return { ok: true, value: 'done' }
      const [first] = this.#sides
      first.empty()
      this.store.setState({
        sides: [first],
        focused: first,
        unfolded: new Set(),
        recent: [],
        toasts: [],
      })
      this.#listed(chosen.value)
      return { ok: true, value: 'done' }
    }).finally(() => {
      this.store.setState({ isChoosing: false })
    })
  }

  open(path: string, startsAt: Start = 'text', side = this.#focused): Promise<boolean> {
    return this.#next(() => this.#show({ kind: 'note', path }, startsAt, side))
  }

  openPicture(path: string): Promise<boolean> {
    const side = this.#focused
    return this.#next(() => this.#show({ kind: 'picture', path }, 'text', side))
  }

  showGraph(): Promise<boolean> {
    const side = this.#focused
    return this.#next(() => this.#show({ kind: 'graph', path: '' }, 'text', side))
  }

  showTab(id: number): Promise<boolean> {
    return this.#next(async () => {
      const side = this.#sideOf(id)
      if (!side) return false
      this.focus(side)
      return side.showTab(side.now.tabs.find((tab) => tab.id === id) ?? null)
    })
  }

  showNextTab(by: 1 | -1): Promise<boolean> {
    return this.#next(() => this.#focused.showNextTab(by))
  }

  closeTab(id: number): Promise<boolean> {
    return this.#next(async () => {
      const side = this.#sideOf(id)
      if (!side) return true
      if (id === side.now.active && !(await side.mayLeave())) return false
      await side.removeTab(id)
      const other = this.#besides(side)
      if (other && side.now.tabs.length === 0) this.#keepOnly(other)
      return true
    })
  }

  focus(side: Side): void {
    const { sides, focused } = this.store.getState()
    if (side !== focused && sides.includes(side)) this.store.setState({ focused: side })
  }

  split(): void {
    this.focus(this.#besides(this.#focused) ?? this.#addSide())
  }

  closeSide(side: Side): Promise<boolean> {
    return this.#next(async () => {
      const other = this.#besides(side)
      if (!other || !(await side.mayLeave())) return false
      const { tabs, active } = side.now
      const shown = tabs.find(({ id }) => id === active)
      other.take(tabs)
      this.#keepOnly(other)
      if (other.now.active === null && shown) await other.show(shown)
      return true
    })
  }

  openBeside(place: Place): Promise<boolean> {
    return this.#next(async () => {
      const from = this.#focused
      const tab = from.tabOf(place.kind, place.path)
      const isShown = tab?.id === from.now.active
      if (tab && isShown && !(await from.mayLeave())) return false
      const to = this.#besides(from) ?? this.#addSide()
      if (tab) {
        to.take([tab])
        await from.removeTab(tab.id, 'nowhere')
      }
      this.focus(to)
      return to.show(place)
    })
  }

  showing(path: string): Side | null {
    return this.#sides.find(({ now }) => now.note?.path === path) ?? null
  }

  graph = (): Promise<Graph> => this.#bridge.graph()

  unfold(folder: string, isUnfolded: boolean): void {
    this.store.setState(({ unfolded }) => ({
      unfolded: new Set(
        isUnfolded ? [...unfolded, folder] : [...unfolded].filter((one) => one !== folder),
      ),
    }))
  }

  unfoldAll(isUnfolded: boolean): void {
    this.store.setState(({ vault }) => ({
      unfolded: new Set(isUnfolded ? vault?.folders : []),
    }))
  }

  setTheme(theme: Theme): void {
    this.store.setState({ theme })
    void this.#bridge.setTheme(theme).catch(() => null)
  }

  setFont(font: string): void {
    this.store.setState({ font })
    void this.#bridge.setFont(font).catch(() => null)
  }

  fonts = (): Promise<readonly string[]> => this.#bridge.fonts()

  setLanguage(language: Language): void {
    void this.#bridge.setLanguage(language).catch(() => null)
  }

  copy(text: string): void {
    void this.#bridge.copy(text).catch(() => null)
  }

  async save(): Promise<boolean> {
    const saved = await Promise.all(this.#sides.map((side) => side.save()))
    return saved.every(Boolean)
  }

  create(folder: string, title: string): Promise<boolean> {
    const side = this.#focused
    return this.#next(() => this.#create(folder, title, 'text', side))
  }

  createUntitled(folder: string, wanted: string, side = this.#focused): Promise<boolean> {
    return this.#next(() => {
      const notes = this.store.getState().vault?.notes ?? []
      return this.#create(folder, freeTitle(wanted, folder, notes), 'title', side)
    })
  }

  async follow(target: string, side = this.#focused): Promise<void> {
    const { titles, vault } = this.store.getState()
    const from = side.now.note?.path ?? ''
    const found = titles.resolve(target, from)
    if (found !== null) {
      await this.open(found, 'text', side)
      return
    }
    const named = folderOf(target.replace(/^\//, ''))
    const isAtTop = named === '' && target.startsWith('/')
    const folder =
      named === ''
        ? folderOf(isAtTop ? '' : from)
        : vault?.folders.find((path) => folded(path) === folded(named))
    if (folder === undefined) {
      this.#tell({ about: 'noFolder', title: named })
      return
    }
    const title = target.slice(target.lastIndexOf('/') + 1)
    await this.#next(() => this.#create(folder, title, 'text', side))
  }

  rename(title: string, side = this.#focused): Promise<Problem | null> {
    return this.#next(async () => {
      side.refuseTitle(false)
      const { note } = side.now
      if (!note || title === titleOf(note.path)) return null
      if (!(await this.save())) return 'unsaved'
      const renamed = await orDisk(this.#bridge.rename(note.path, title))
      if (!renamed.ok) {
        side.refuseTitle(true)
        return renamed.problem
      }
      await this.#afterMove(note.path, renamed.value)
      return null
    })
  }

  renamePicture(path: string, title: string): Promise<Problem | null> {
    return this.#next(async () => {
      if (!(await this.save())) return 'unsaved'
      const renamed = await orDisk(this.#bridge.rename(path, title))
      if (!renamed.ok) return renamed.problem
      this.#tell({ about: 'renamed', title: lastName(renamed.value.path) })
      await this.#afterMove(path, renamed.value)
      return null
    })
  }

  move(path: string, folder: string): Promise<void> {
    return this.#next(async () => {
      if (folderOf(path) === folder || !(await this.save())) return
      const moved = await orDisk(this.#bridge.move(path, folder))
      if (!moved.ok) {
        this.#tell({ about: 'problem', problem: moved.problem, title: titleOf(path) })
        return
      }
      this.#showInside(folder)
      this.#tell({ about: 'moved', title: titleOf(path), folder })
      await this.#afterMove(path, moved.value)
    })
  }

  addFiles(folder: string, files: readonly File[], folders: readonly string[] = []): Promise<void> {
    return this.#next(async () => {
      const notAdded: NotAdded[] = folders.map((title) => ({ title, problem: 'folder' }))
      for (const file of files) {
        const problem = await this.#addFile(folder, file)
        if (problem !== null) notAdded.push({ title: file.name, problem })
      }
      const count = files.length + folders.length - notAdded.length
      if (count > 0) {
        this.#showInside(folder)
        this.#tell({ about: 'added', count })
      }
      if (notAdded.length > 0) this.#tell({ about: 'notAdded', files: notAdded })
      await this.#list()
      await this.#lookForLinks()
    })
  }

  discard(path: string): Promise<void> {
    return this.#next(() => this.#discard(path, titleOf(path), () => this.#bridge.discard(path)))
  }

  createFolder(parent: string, name: string): Promise<Problem | null> {
    return this.#next(async () => {
      const created = await orDisk(this.#bridge.createFolder(parent, name))
      if (!created.ok) return created.problem
      this.#tell({ about: 'folderCreated', title: name })
      await this.#list()
      return null
    })
  }

  renameFolder(path: string, name: string): Promise<Problem | null> {
    return this.#next(async () => {
      if (!(await this.save())) return 'unsaved'
      const renamed = await orDisk(this.#bridge.renameFolder(path, name))
      if (!renamed.ok) return renamed.problem
      this.#tell({ about: 'renamed', title: lastName(renamed.value.path) })
      await this.#afterMove(path, renamed.value)
      return null
    })
  }

  discardFolder(path: string): Promise<void> {
    return this.#next(() =>
      this.#discard(path, lastName(path), () => this.#bridge.discardFolder(path)),
    )
  }

  noticed(paths: readonly string[]): Promise<void> {
    return this.#next(async () => {
      await this.#list()
      await this.#eachSide(async (side) => {
        if (paths.includes(side.now.note?.path ?? '')) await side.lookAgain()
        await side.tidyTabs()
      })
      await this.#lookForLinks()
    })
  }

  search = async (query: string): Promise<readonly SearchResult[]> => {
    await this.save()
    return this.#bridge.search(query)
  }

  pictureUrl(target: string, from = ''): Promise<string | null> {
    return this.#bridge.pictureUrl(target, from)
  }

  dismiss(id: number): void {
    this.store.setState(({ toasts }) => ({ toasts: toasts.filter((one) => one.id !== id) }))
  }

  get #sides(): readonly [Side, ...Side[]] {
    const { sides, focused } = this.store.getState()
    const [first = focused, ...others] = sides
    return [first, ...others]
  }

  get #focused(): Side {
    return this.store.getState().focused
  }

  #besides(side: Side): Side | null {
    return this.#sides.find((one) => one !== side) ?? null
  }

  #sideOf(id: number): Side | null {
    return this.#sides.find(({ now }) => now.tabs.some((tab) => tab.id === id)) ?? null
  }

  #newId = (): number => {
    this.#ids += 1
    return this.#ids
  }

  #newSide(): Side {
    return new Side({
      bridge: this.#bridge,
      next: (work) => this.#next(work),
      newId: this.#newId,
      vault: () => this.store.getState().vault,
      list: () => this.#list(),
      tell: (message) => {
        this.#tell(message)
      },
      opened: (path, startsAt) => {
        this.#noteOpened(path, startsAt)
      },
      saved: () => void this.#lookForLinks(),
    })
  }

  #addSide(): Side {
    const added = this.#newSide()
    this.store.setState({ sides: [this.#focused, added] })
    return added
  }

  #keepOnly(side: Side): void {
    this.store.setState({ sides: [side], focused: side })
  }

  async #eachSide(work: (side: Side) => Promise<void>): Promise<void> {
    for (const side of this.#sides) await work(side)
  }

  async #show(place: Place, startsAt: Start, wanted: Side): Promise<boolean> {
    const side = this.#sides.includes(wanted) ? wanted : this.#focused
    const other = this.#besides(side)
    const there = other?.tabOf(place.kind, place.path)
    if (other && there) {
      if (there.id === other.now.active) {
        this.focus(other)
        return other.show(place, startsAt)
      }
      side.take([there])
      await other.removeTab(there.id)
    }
    return side.show(place, startsAt)
  }

  #noteOpened(path: string | null, startsAt: Start): void {
    this.store.setState(({ recent, toasts, unfolded }) => ({
      toasts: startsAt === 'nowhere' ? toasts : doneOnly(toasts),
      ...(path === null
        ? {}
        : {
            unfolded: new Set([...unfolded, ...foldersAbove(path)]),
            recent: [path, ...recent.filter((other) => other !== path)],
          }),
    }))
  }

  async #discard(path: string, title: string, ask: () => Promise<Answer<null>>): Promise<void> {
    const holding = () => this.#sides.filter(({ now }) => isInside(now.note?.path ?? '', path))
    for (const side of holding()) if (!(await side.save())) return
    const discarded = await orDisk(ask())
    if (!discarded.ok) {
      this.#tell({ about: 'problem', problem: discarded.problem, title })
      return
    }
    for (const side of holding()) side.closeGone()
    this.#tell({ about: 'binned', title })
    await this.#list()
    await this.#eachSide((side) => side.tidyTabs())
    await this.#lookForLinks()
  }

  #next<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#last.then(work)
    this.#last = result.catch(() => null)
    return result
  }

  async #afterMove(path: string, { path: renamed, skipped }: Renamed): Promise<void> {
    const moved = movedAlong(path, renamed)
    for (const side of this.#sides) side.followMove(moved)
    this.store.setState(({ recent, unfolded }) => ({
      unfolded: new Set([...unfolded].map(moved)),
      recent: recent.map(moved),
    }))
    if (skipped.length > 0) this.#tell({ about: 'skipped', titles: skipped.map(titleOf) })
    await this.#list()
    await this.#eachSide((side) => side.lookAgain(meetingOwnRewriting))
    await this.#lookForLinks()
  }

  async #addFile(folder: string, file: File): Promise<Problem | null> {
    if (isTooLarge(file.size)) return 'too-large'
    if (!isNote(file.name) && !isPicture(file.name)) return 'not-picture'
    const bytes = await file.arrayBuffer().catch(() => null)
    if (bytes === null) return 'gone'
    if (isPicture(file.name)) {
      const added = this.#bridge.addPicture(folder, file.name, new Uint8Array(bytes))
      return problemIn(await orDisk(added))
    }
    const text = decoded(bytes)
    if (text === null) return 'not-text'
    const named = usableName(titleOf(file.name), titleOf(file.name))
    const title = freeTitle(named, folder, this.store.getState().vault?.notes ?? [])
    const created = await orDisk(this.#bridge.create(folder, title, text))
    await this.#list()
    return problemIn(created)
  }

  #showInside(folder: string): void {
    if (folder === '') return
    this.store.setState(({ unfolded }) => ({
      unfolded: new Set([...unfolded, folder, ...foldersAbove(folder)]),
    }))
  }

  #tell(message: Message): void {
    this.#told += 1
    const toast = { id: this.#told, message }
    this.store.setState(({ toasts }) => ({ toasts: withToast(toasts, toast) }))
  }

  #listed(vault: Listing | null): void {
    this.store.setState({
      vault,
      titles: indexOf(vault),
      pictureAt: pictureFinder(vault?.pictures ?? []),
    })
    for (const side of this.#sides) side.listed(vault)
  }

  async #list(): Promise<void> {
    const vault = await this.#bridge.list().catch(() => this.store.getState().vault)
    this.#listed(vault)
  }

  async #listVaults(): Promise<void> {
    const vaults = await this.#bridge.vaults().catch(() => this.store.getState().vaults)
    this.store.setState({ vaults })
  }

  async #lookForLinks(): Promise<void> {
    await Promise.all(this.#sides.map((side) => side.lookForLinks()))
  }

  async #create(folder: string, title: string, startsAt: Start, side: Side): Promise<boolean> {
    if (!(await side.save())) return false
    const created = await orDisk(this.#bridge.create(folder, title, ''))
    if (!created.ok) {
      this.#tell({ about: 'problem', problem: created.problem, title })
      return false
    }
    await this.#list()
    return this.#show({ kind: 'note', path: created.value.path }, startsAt, side)
  }
}
