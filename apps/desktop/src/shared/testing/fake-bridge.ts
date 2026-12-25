import {
  folded,
  folderOf,
  isInside,
  movedAlong,
  NoteIndex,
  notePath,
  renamedPicture,
  titleForPicture,
} from '@app/core'

import type { Answer, Bridge, Language, Problem, Theme } from '../bridge'

function foldersOver(path: string): string[] {
  const folder = folderOf(path)
  return folder === '' ? [] : [folder, ...foldersOver(folder)]
}

const lastName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

const refuse = (problem: Problem) => ({ ok: false, problem }) as const
const give = <T>(value: T): Answer<T> => ({ ok: true, value })

export class FakeVault {
  files = new Map<string, string>()
  next: Map<string, string> | null = null
  isLocked = false
  readonly binned: string[] = []
  readonly folders = new Set<string>()
  readonly pictures = new Set<string>()
  theme: Theme = 'system'
  language: Language = 'vi'
  font = ''
  installed = ['Arial', 'Times New Roman', 'Verdana']
  open = 'D:/Kho'
  readonly vaults: Map<string, Map<string, string>>
  copied = ''
  isFull = false
  save: () => Promise<boolean> = () => Promise.resolve(true)
  #hear: (paths: readonly string[]) => void = () => undefined
  readonly bridge: Bridge

  constructor(files: Record<string, string>, isOpen = true) {
    for (const [path, text] of Object.entries(files)) this.files.set(path, text)
    this.vaults = new Map(isOpen ? [[this.open, this.files]] : [])
    let isChosen = isOpen
    let id = 1
    const list = () => ({
      id: String(id),
      name: lastName(this.open),
      folders: [...new Set([...this.folders, ...[...this.files.keys()].flatMap(foldersOver)])],
      notes: [...this.files.keys()],
      pictures: [...this.pictures],
    })
    const index = () => {
      const made = new NoteIndex()
      for (const [path, text] of this.files) made.set(path, text)
      return made
    }
    const isTaken = (path: string, except?: string) =>
      [...this.files.keys()].some((other) => other !== except && folded(other) === folded(path))
    const go = (path: string, stored: Map<string, string>) => {
      if (isChosen) this.vaults.set(this.open, this.files)
      this.vaults.set(path, stored)
      this.files = stored
      this.open = path
      isChosen = true
      id += 1
    }
    const relocate = (path: string, to: string) => {
      const text = this.files.get(path)
      const isOfPicture = this.pictures.has(path)
      if (text === undefined && !isOfPicture) return refuse('gone')
      const isPictureTaken = to !== path && this.pictures.has(to)
      if (isTaken(to, path) || isPictureTaken) return refuse('taken')
      const moved = movedAlong(path, to)
      const edits = index().editsForMoves(moved, [...this.pictures])
      if (isOfPicture) {
        this.pictures.delete(path)
        this.pictures.add(to)
      } else {
        this.files.delete(path)
        this.files.set(to, text ?? '')
      }
      for (const edit of edits) this.files.set(edit.path, edit.text)
      return give({ path: to, rewritten: edits.map((edit) => edit.path), skipped: [] })
    }
    const answer = <T>(work: () => T) => Promise.resolve().then(work)
    this.bridge = {
      platform: 'windows',
      openLastVault: () => answer(() => (isChosen ? list() : null)),
      chooseVault: () =>
        answer(() => {
          if (this.next) {
            go(`D:/Kho ${id + 1}`, this.next)
            this.next = null
          } else if (!isChosen) go(this.open, this.files)
          return give(list())
        }),
      createVault: (name) =>
        answer(() => {
          const path = `D:/${name}`
          if (this.vaults.has(path)) return refuse('taken')
          go(path, new Map())
          return give(list())
        }),
      vaults: () =>
        answer(() =>
          [...this.vaults.keys()].map((path) => ({
            path,
            name: lastName(path),
            isOpen: isChosen && path === this.open,
          })),
        ),
      openVault: (path) =>
        answer(() => {
          const stored = this.vaults.get(path)
          if (!stored) return refuse('gone')
          go(path, stored)
          return give(list())
        }),
      forgetVault: (path) =>
        answer(() => {
          this.vaults.delete(path)
          if (path === this.open) isChosen = false
          return give(isChosen ? list() : null)
        }),
      list: () => answer(() => (isChosen ? list() : null)),
      read: (path) =>
        answer(() => {
          const text = this.files.get(path)
          if (this.isLocked) return refuse('disk')
          return text === undefined ? refuse('gone') : give({ text, version: `of ${text}` })
        }),
      write: (path, text, base) =>
        answer(() => {
          const stored = this.files.get(path)
          if (stored === undefined) return refuse('gone')
          if (stored !== text && base !== `of ${stored}`) return refuse('changed')
          if (this.isFull) return refuse('disk')
          this.files.set(path, text)
          return give({ version: `of ${text}` })
        }),
      create: (folder, title, text) =>
        answer(() => {
          const path = notePath(folder, title)
          if (folder !== '' && !list().folders.includes(folder)) return refuse('gone')
          if (isTaken(path)) return refuse('taken')
          this.files.set(path, text)
          return give({ path })
        }),
      rename: (path, title) =>
        answer(() => {
          const renamed = this.pictures.has(path)
            ? renamedPicture(path, titleForPicture(path, title))
            : notePath(folderOf(path), title)
          return relocate(path, renamed)
        }),
      move: (path, folder) =>
        answer(() =>
          relocate(path, folder === '' ? lastName(path) : `${folder}/${lastName(path)}`),
        ),
      discard: (path) =>
        answer(() => {
          this.binned.push(this.files.get(path) ?? '')
          this.files.delete(path)
          this.pictures.delete(path)
          return give(null)
        }),
      createFolder: (parent, name) =>
        answer(() => {
          const path = parent === '' ? name : `${parent}/${name}`
          if (list().folders.some((other) => folded(other) === folded(path))) return refuse('taken')
          this.folders.add(path)
          return give({ path })
        }),
      renameFolder: (path, name) =>
        answer(() => {
          const parent = folderOf(path)
          const renamed = parent === '' ? name : `${parent}/${name}`
          if (!list().folders.includes(path)) return refuse('gone')
          if (list().folders.includes(renamed)) return refuse('taken')
          const moved = movedAlong(path, renamed)
          const edits = index().editsForMoves(moved, [...this.pictures])
          this.files = new Map([...this.files].map(([one, text]) => [moved(one), text]))
          for (const edit of edits) this.files.set(edit.path, edit.text)
          for (const set of [this.folders, this.pictures]) {
            const all = [...set].map(moved)
            set.clear()
            for (const one of all) set.add(one)
          }
          return give({ path: renamed, rewritten: edits.map((edit) => edit.path), skipped: [] })
        }),
      discardFolder: (path) =>
        answer(() => {
          for (const [one, text] of [...this.files])
            if (isInside(one, path)) {
              this.binned.push(text)
              this.files.delete(one)
            }
          for (const set of [this.folders, this.pictures])
            for (const one of [...set]) if (isInside(one, path)) set.delete(one)
          return give(null)
        }),
      theme: () => answer(() => this.theme),
      setTheme: (theme) =>
        answer(() => {
          this.theme = theme
          return null
        }),
      language: () => answer(() => this.language),
      setLanguage: (language) =>
        answer(() => {
          this.language = language
          return null
        }),
      font: () => answer(() => this.font),
      setFont: (font) =>
        answer(() => {
          this.font = font
          return null
        }),
      fonts: () => answer(() => this.installed),
      copy: (text) =>
        answer(() => {
          this.copied = text
          return null
        }),
      search: (query) => answer(() => index().search(query, 50)),
      linksTo: (path) => answer(() => index().linksTo(path)),
      graph: () => answer(() => index().graph()),
      follow: (target, from) => answer(() => index().resolve(target, from)),
      savePicture: () => answer(() => give({ name: 'a.png' })),
      addPicture: (folder, name) =>
        answer(() => {
          const path = folder === '' ? name : `${folder}/${name}`
          this.pictures.add(path)
          return give({ path })
        }),
      pictureUrl: (target) => answer(() => `app://vault/${target}`),
      onChange: (listener) => {
        this.#hear = listener
        return () => undefined
      },
      beforeClose: (save) => {
        this.save = save
      },
    }
  }

  changeOutside(path: string, text: string | null): void {
    if (text === null) this.files.delete(path)
    else this.files.set(path, text)
    this.#hear([path])
  }
}
