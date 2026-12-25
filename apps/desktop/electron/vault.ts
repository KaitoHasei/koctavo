import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

import {
  type Edit,
  folded,
  folderOf,
  forEditing,
  forStoring,
  freeName,
  isInside,
  isTooLarge,
  movedAlong,
  nameProblem,
  NoteIndex,
  notePath,
  pictureFor,
  pictureTitle,
  renamedPicture,
  titleForPicture,
  titleFrom,
  titleOf,
  usableName,
} from '@app/core'

import type { Graph, Listing, NoteText, Renamed, SearchResult } from '../src/shared/bridge.ts'
import { createFile, moveFile, recaseFile, replaceFile, versionOf } from './files.ts'
import { pictureType } from './picture-type.ts'
import { Refusal } from './refusal.ts'
import { inBatches, placeInside, type Stamp, stampOf, walk } from './walk.ts'

const MOST_RESULTS = 50
const A_DAY = 24 * 60 * 60 * 1000
const UNSEEN: Stamp = { modified: -1, size: -1 }

interface BasedEdit extends Edit {
  readonly base: string
}

interface Known extends Stamp {
  readonly version: string | null
}

function decoded(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return null
  }
}

function textIn(bytes: Uint8Array): string {
  const text = decoded(bytes)
  if (text === null) throw new Refusal('not-text')
  return text
}

const isUnder = (path: string, places: readonly string[]) =>
  places.some((place) => isInside(path, place))

function isSame(some: readonly string[], others: ReadonlySet<string>): boolean {
  return some.length === others.size && some.every((one) => others.has(one))
}

const inFolder = (folder: string, name: string) => (folder === '' ? name : `${folder}/${name}`)

export class Vault {
  readonly #id = randomUUID()
  readonly #root: string
  readonly #discardFile: (path: string) => Promise<void>
  readonly #index = new NoteIndex()
  readonly #known = new Map<string, Known>()
  #folders: string[] = []
  #pictures = new Set<string>()
  #unannounced: string[] = []
  #last: Promise<unknown> = Promise.resolve()

  private constructor(root: string, discardFile: (path: string) => Promise<void>) {
    this.#root = root
    this.#discardFile = discardFile
  }

  static async open(root: string, discardFile: (path: string) => Promise<void>): Promise<Vault> {
    const vault = new Vault(root, discardFile)
    await vault.refresh()
    await vault.#clearLeftovers()
    return vault
  }

  list(): Listing {
    return {
      id: this.#id,
      name: basename(this.#root) || this.#root,
      folders: this.#folders,
      notes: [...this.#known.keys()],
      pictures: [...this.#pictures],
    }
  }

  search = (query: string): SearchResult[] => this.#index.search(query, MOST_RESULTS)

  linksTo = (path: string): string[] => this.#index.linksTo(path)

  graph = (): Graph => this.#index.graph()

  follow = (target: string, from: string): string | null => this.#index.resolve(target, from)

  picture = (target: string, from: string): string | null =>
    pictureFor(target, from, this.#pictures)

  settled(): Promise<unknown> {
    return this.#last
  }

  refresh(): Promise<string[]> {
    return this.#next(async () => this.#withUnannounced(await this.#refresh()))
  }

  refreshNote(path: string): Promise<string[]> {
    return this.#next(async () => {
      if (!this.#known.has(path)) return this.#withUnannounced(await this.#refresh())
      const stamp = await stampOf(join(this.#root, path))
      const isChanged = stamp === null || (await this.#look(path, stamp))
      if (stamp === null) this.#forget(path)
      return this.#withUnannounced(isChanged ? [path] : [])
    })
  }

  read(path: string): Promise<NoteText> {
    return this.#next(async () => {
      const place = await this.#placeOf(path)
      const stamp = await stampOf(place)
      const bytes = await readFile(place)
      const text = textIn(bytes)
      this.#learn(path, bytes, stamp ?? UNSEEN)
      return { text: forEditing(text), version: versionOf(bytes) }
    })
  }

  write(path: string, text: string, base: string): Promise<{ version: string }> {
    return this.#next(async () => ({
      version: await this.#store(path, base, (stored) => forStoring(text, stored)),
    }))
  }

  create(folder: string, typed: string, text: string): Promise<{ path: string }> {
    return this.#next(async () => {
      const title = titleFrom(typed)
      if (nameProblem(title) !== null) throw new Refusal('name')
      this.#knownFolder(folder)
      const path = notePath(folder, title)
      if ((await this.#namesIn(folder)).has(folded(`${title}.md`))) throw new Refusal('taken')
      const bytes = Buffer.from(text)
      await createFile(join(this.#root, path), bytes)
      this.#learn(path, bytes, UNSEEN)
      return { path }
    })
  }

  rename(path: string, typed: string): Promise<Renamed> {
    return this.#next(async () => {
      const isOfPicture = this.#pictures.has(path)
      const title = isOfPicture ? titleForPicture(path, typed) : titleFrom(typed)
      if (nameProblem(title) !== null) throw new Refusal('name')
      return this.#relocate(
        path,
        isOfPicture ? renamedPicture(path, title) : notePath(folderOf(path), title),
      )
    })
  }

  move(path: string, folder: string): Promise<Renamed> {
    return this.#next(async () => {
      this.#knownFolder(folder)
      return this.#relocate(path, inFolder(folder, basename(path)))
    })
  }

  createFolder(parent: string, name: string): Promise<{ path: string }> {
    return this.#next(async () => {
      if (nameProblem(name) !== null) throw new Refusal('name')
      this.#knownFolder(parent)
      if ((await this.#namesIn(parent)).has(folded(name))) throw new Refusal('taken')
      const path = inFolder(parent, name)
      await mkdir(join(this.#root, path))
      this.#folders = [...this.#folders, path].sort()
      return { path }
    })
  }

  renameFolder(path: string, name: string): Promise<Renamed> {
    return this.#next(async () => {
      if (nameProblem(name) !== null) throw new Refusal('name')
      this.#unannounced.push(...(await this.#refresh()))
      const from = await this.#folderAt(path)
      const renamed = inFolder(folderOf(path), name)
      if (renamed === path) return { path, rewritten: [], skipped: [] }
      const others = await this.#namesIn(folderOf(path), basename(path))
      if (others.has(folded(name))) throw new Refusal('taken')
      const moved = movedAlong(path, renamed)
      const edits = this.#based(this.#index.editsForMoves(moved, [...this.#pictures]), moved)
      await recaseFile(from, join(this.#root, renamed))
      const seen = await this.#refresh()
      this.#unannounced.push(...seen.filter((one) => one !== '' && !isUnder(one, [path, renamed])))
      return { path: renamed, ...(await this.#rewrite(edits)) }
    })
  }

  discardFolder(path: string): Promise<null> {
    return this.#next(async () => {
      const place = await this.#folderAt(path)
      await this.#discardFile(place).catch(() => {
        throw new Refusal('disk')
      })
      for (const note of [...this.#known.keys()]) if (isInside(note, path)) this.#forget(note)
      this.#folders = this.#folders.filter((folder) => !isInside(folder, path))
      this.#pictures = new Set([...this.#pictures].filter((one) => !isInside(one, path)))
      return null
    })
  }

  discard(path: string): Promise<null> {
    return this.#next(async () => {
      const place = await this.#fileAt(path)
      await this.#discardFile(place).catch(() => {
        throw new Refusal('disk')
      })
      this.#forget(path)
      this.#pictures.delete(path)
      return null
    })
  }

  savePicture(note: string, bytes: Uint8Array): Promise<{ name: string }> {
    return this.#next(async () => {
      await this.#placeOf(note)
      const title = nameProblem(titleOf(note)) === null ? titleOf(note) : 'picture'
      return { name: await this.#storePicture(folderOf(note), title, bytes) }
    })
  }

  addPicture(folder: string, name: string, bytes: Uint8Array): Promise<{ path: string }> {
    return this.#next(async () => {
      this.#knownFolder(folder)
      const title = usableName(pictureTitle(name), 'picture')
      return { path: inFolder(folder, await this.#storePicture(folder, title, bytes)) }
    })
  }

  async pictureStamp(path: string): Promise<string | null> {
    const stamp = await placeInside(this.#root, path)
      .then(stampOf)
      .catch(() => null)
    return stamp && `${Math.round(stamp.modified)}-${stamp.size}`
  }

  async readPicture(path: string): Promise<Uint8Array | null> {
    if (!this.#pictures.has(path)) return null
    const place = await placeInside(this.#root, path)
    const stamp = await stampOf(place)
    return stamp === null || isTooLarge(stamp.size) ? null : readFile(place)
  }

  #next<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#last.then(work)
    this.#last = result.catch(() => null)
    return result
  }

  #withUnannounced(changed: readonly string[]): string[] {
    const all = new Set([...this.#unannounced, ...changed])
    this.#unannounced = []
    return [...all]
  }

  async #clearLeftovers(): Promise<void> {
    const { leftovers } = await walk(this.#root)
    for (const path of leftovers) {
      const place = join(this.#root, path)
      const stamp = await stampOf(place).catch(() => null)
      if (stamp && Date.now() - stamp.modified > A_DAY)
        await this.#discardFile(place).catch(() => null)
    }
  }

  async #refresh(): Promise<string[]> {
    const { folders: read, pictures, notes, unread } = await walk(this.#root)
    const folders = [
      ...new Set([...read, ...this.#folders.filter((path) => isUnder(path, unread))]),
    ].sort()
    const changed: string[] = []
    for (const path of this.#known.keys()) {
      if (notes.has(path) || isUnder(path, unread)) continue
      this.#forget(path)
      changed.push(path)
    }
    await inBatches([...notes], async ([path, stamp]) => {
      if (await this.#look(path, stamp)) changed.push(path)
    })
    const shown = [
      ...new Set([...pictures, ...[...this.#pictures].filter((path) => isUnder(path, unread))]),
    ]
    if (!isSame(folders, new Set(this.#folders)) || !isSame(shown, this.#pictures)) changed.push('')
    this.#folders = folders
    this.#pictures = new Set(shown)
    return changed
  }

  async #look(path: string, stamp: Stamp): Promise<boolean> {
    const known = this.#known.get(path)
    if (known?.version && known.modified === stamp.modified && known.size === stamp.size)
      return false
    const bytes = await readFile(join(this.#root, path)).catch(() => null)
    if (bytes) return this.#learn(path, bytes, stamp)
    if (known) return false
    this.#index.set(path, '')
    this.#known.set(path, { ...stamp, version: null })
    return true
  }

  #learn(path: string, bytes: Uint8Array, stamp: Stamp): boolean {
    const version = versionOf(bytes)
    const isNew = this.#known.get(path)?.version !== version
    if (isNew) this.#index.set(path, decoded(bytes) ?? '')
    this.#known.set(path, { ...stamp, version })
    return isNew
  }

  #forget(path: string): void {
    this.#index.remove(path)
    this.#known.delete(path)
  }

  #based(edits: readonly Edit[], moved: (path: string) => string): BasedEdit[] {
    const before = new Map([...this.#known].map(([path, { version }]) => [moved(path), version]))
    return edits.map((edit) => ({ ...edit, base: before.get(edit.path) ?? '' }))
  }

  async #rewrite(edits: readonly BasedEdit[]): Promise<Omit<Renamed, 'path'>> {
    const rewritten: string[] = []
    const skipped: string[] = []
    for (const { path, base, text, isPartial } of edits) {
      const isWritten = await this.#store(path, base, () => text).then(
        () => true,
        () => false,
      )
      ;(isWritten && !isPartial ? rewritten : skipped).push(path)
    }
    return { rewritten, skipped }
  }

  async #storePicture(folder: string, title: string, bytes: Uint8Array): Promise<string> {
    const type = pictureType(bytes)
    if (type === null) throw new Refusal('not-picture')
    if (isTooLarge(bytes.length)) throw new Refusal('too-large')
    const name = freeName(title, `.${type}`, await this.#namesIn(folder))
    await createFile(join(this.#root, folder, name), bytes)
    this.#pictures.add(inFolder(folder, name))
    return name
  }

  async #relocate(path: string, wanted: string): Promise<Renamed> {
    this.#unannounced.push(...(await this.#refresh()))
    const from = await this.#fileAt(path)
    if (wanted === path) return { path, rewritten: [], skipped: [] }
    const moved = (known: string) => (known === path ? wanted : known)
    const edits = this.#based(this.#index.editsForMoves(moved, [...this.#pictures]), moved)
    await this.#move(path, from, wanted)
    return { path: wanted, ...(await this.#rewrite(edits)) }
  }

  #knownFolder(folder: string): void {
    if (folder !== '' && !this.#folders.includes(folder)) throw new Refusal('gone')
  }

  async #folderAt(path: string): Promise<string> {
    if (path === '' || !this.#folders.includes(path)) throw new Refusal('gone')
    return placeInside(this.#root, path)
  }

  async #fileAt(path: string): Promise<string> {
    if (!this.#pictures.has(path)) return this.#placeOf(path)
    return placeInside(this.#root, path)
  }

  async #placeOf(path: string): Promise<string> {
    if (!this.#known.has(path)) throw new Refusal('gone')
    return placeInside(this.#root, path)
  }

  async #namesIn(folder: string, except?: string): Promise<Set<string>> {
    const names = await readdir(await placeInside(this.#root, folder))
    return new Set(names.filter((name) => name !== except).map(folded))
  }

  async #store(path: string, base: string, change: (stored: string) => string): Promise<string> {
    const place = await this.#placeOf(path)
    const bytes = await replaceFile(place, base, (stored) => Buffer.from(change(textIn(stored))))
    this.#learn(path, bytes, UNSEEN)
    return versionOf(bytes)
  }

  async #move(path: string, from: string, renamed: string): Promise<void> {
    const to = join(this.#root, renamed)
    const others = await this.#namesIn(folderOf(renamed), basename(path))
    if (others.has(folded(basename(renamed)))) throw new Refusal('taken')
    await (folded(renamed) === folded(path) ? recaseFile(from, to) : moveFile(from, to))
    if (this.#pictures.delete(path)) {
      this.#pictures.add(renamed)
      return
    }
    const bytes = await readFile(to)
    this.#forget(path)
    this.#learn(renamed, bytes, UNSEEN)
  }
}
