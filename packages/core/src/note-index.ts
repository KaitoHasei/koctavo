import { findLinks, isLinkable, type NoteLink, retarget } from './links.ts'
import { folded, folderOf, titleOf } from './names.ts'
import { isPicture, pictureFinder } from './pictures.ts'
import { searchable, snippet, termsOf } from './search.ts'

interface Entry {
  readonly path: string
  readonly text: string
  readonly links: readonly NoteLink[]
  readonly plainTitle: string
  readonly plainText: string
}

export interface Found {
  readonly path: string
  readonly snippet: string | null
}

export interface Edit {
  readonly path: string
  readonly text: string
  readonly isPartial?: boolean
}

export interface Graph {
  readonly notes: readonly string[]
  readonly links: readonly (readonly [number, number])[]
}

const withoutExtension = (path: string) => path.replace(/\.md$/i, '')
const endingsOf = (path: string) =>
  path
    .split('/')
    .map((_, at, parts) => parts.slice(-1 - at).join('/'))
    .slice(1)
const byLengthThenName = (a: string, b: string) => a.length - b.length || a.localeCompare(b)

export class NoteIndex {
  readonly #notes = new Map<string, Entry>()
  readonly #byTitle = new Map<string, Set<string>>()

  set(path: string, text: string): void {
    this.#add({
      path,
      text,
      links: findLinks(text),
      plainTitle: searchable(titleOf(path)),
      plainText: searchable(text),
    })
  }

  remove(path: string): void {
    this.#notes.delete(path)
    this.#byTitle.get(folded(titleOf(path)))?.delete(path)
  }

  paths(): string[] {
    return [...this.#notes.keys()]
  }

  text(path: string): string | null {
    return this.#notes.get(path)?.text ?? null
  }

  resolve(target: string, from: string): string | null {
    const wanted = folded(withoutExtension(target))
    const candidates = [...(this.#byTitle.get(titleOf(wanted)) ?? [])]
    const pathOf = (path: string) => folded(withoutExtension(path))
    if (wanted.startsWith('/'))
      return candidates.find((path) => `/${pathOf(path)}` === wanted) ?? null
    if (wanted.includes('/')) {
      const exact = candidates.find((path) => pathOf(path) === wanted)
      const ending = candidates.filter((path) => pathOf(path).endsWith(`/${wanted}`))
      return exact ?? ending.sort(byLengthThenName)[0] ?? null
    }
    const beside = candidates.find((path) => folderOf(path) === folderOf(from))
    return beside ?? candidates.sort(byLengthThenName)[0] ?? null
  }

  linksTo(path: string): string[] {
    return [...this.#notes.values()]
      .filter((note) => note.path !== path && this.#names(note, path))
      .map((note) => note.path)
      .sort((a, b) => titleOf(a).localeCompare(titleOf(b)))
  }

  graph(): Graph {
    const notes = this.paths().sort((a, b) => a.localeCompare(b))
    const places = new Map(notes.map((path, at) => [path, at]))
    const links = new Map<number, [number, number]>()
    for (const [from, path] of notes.entries())
      for (const { target } of this.#notes.get(path)?.links ?? []) {
        const to = places.get(this.resolve(target, path) ?? '')
        if (to === undefined || to === from) continue
        const pair: [number, number] = [Math.min(from, to), Math.max(from, to)]
        links.set(pair[0] * notes.length + pair[1], pair)
      }
    return { notes, links: [...links.values()] }
  }

  linkTextFor(path: string): string {
    const title = titleOf(path)
    const alone = [...(this.#byTitle.get(folded(title)) ?? [])].every((other) => other === path)
    if (alone) return title
    return folderOf(path) === '' ? `/${title}` : withoutExtension(path)
  }

  editsForRename(from: string, to: string): Edit[] {
    return this.editsForMoves((path) => (path === from ? to : path))
  }

  editsForMoves(moved: (path: string) => string, pictures: readonly string[] = []): Edit[] {
    const after = new NoteIndex()
    const pictureBefore = pictureFinder(pictures)
    const pictureAfter = pictureFinder(pictures.map(moved))
    for (const note of this.#notes.values()) after.#add({ ...note, path: moved(note.path) })
    return [...this.#notes.values()]
      .map(({ path, text }) => {
        let isPartial = false
        const changed = retarget(text, ({ target }) => {
          const from = moved(path)
          const note = this.resolve(target, path)
          const was = note ?? (isPicture(target) ? pictureBefore(target, path) : null)
          if (was === null) return null
          const find = (name: string) =>
            note === null ? pictureAfter(name, from) : after.resolve(name, from)
          if (find(target) === moved(was)) return null
          const full = note === null ? moved(was) : withoutExtension(moved(was))
          const usual = note === null ? full : after.linkTextFor(moved(was))
          const found = [usual, ...endingsOf(full)].find(
            (name) => isLinkable(name) && find(name) === moved(was),
          )
          if (found === undefined) isPartial = true
          return found ?? null
        })
        return { path: moved(path), before: text, text: changed, isPartial }
      })
      .filter(({ before, text, isPartial }) => before !== text || isPartial)
      .map(({ path, text, isPartial }) => ({ path, text, ...(isPartial ? { isPartial } : {}) }))
  }

  search(query: string, limit: number): Found[] {
    const terms = termsOf(query)
    const [first] = terms
    if (first === undefined) return []
    const whole = terms.join(' ')
    return [...this.#notes.values()]
      .filter((note) =>
        terms.every((term) => note.plainTitle.includes(term) || note.plainText.includes(term)),
      )
      .map((note) => {
        const inTitle = terms.every((term) => note.plainTitle.includes(term))
        const rank =
          note.plainTitle === whole ? 0 : note.plainTitle.startsWith(whole) ? 1 : inTitle ? 2 : 3
        return { note, rank }
      })
      .sort(
        (a, b) =>
          a.rank - b.rank ||
          a.note.plainTitle.localeCompare(b.note.plainTitle) ||
          a.note.path.localeCompare(b.note.path),
      )
      .slice(0, limit)
      .map(({ note, rank }) => ({
        path: note.path,
        snippet:
          rank < 3
            ? null
            : snippet(note.text, terms.find((term) => note.plainText.includes(term)) ?? first),
      }))
  }

  #add(note: Entry): void {
    this.#notes.set(note.path, note)
    const title = folded(titleOf(note.path))
    this.#byTitle.set(title, (this.#byTitle.get(title) ?? new Set()).add(note.path))
  }

  #names(note: Entry, path: string): boolean {
    return note.links.some(({ target }) => this.resolve(target, note.path) === path)
  }
}
