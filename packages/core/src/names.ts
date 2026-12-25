const MARKDOWN = /\.md$/i
const REFUSED_CHARACTERS = /[<>:"/\\|?*#^[\]\p{Cc}]/u
const RESERVED_ON_WINDOWS = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i
const LONGEST_NAME = 200

export type NameProblem = 'empty' | 'character' | 'reserved' | 'edge' | 'long'

export const folded = (name: string) => name.normalize('NFC').toLowerCase()

export const isNote = (path: string) => MARKDOWN.test(path)

export const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0))

export const titleOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(MARKDOWN, '')

export const titleFrom = (typed: string) => typed.replace(/(\.md)+$/i, '')

export const isInside = (path: string, folder: string) =>
  path === folder || path.startsWith(`${folder}/`)

export const movedAlong = (from: string, to: string) => (path: string) =>
  isInside(path, from) ? to + path.slice(from.length) : path

export function foldersAbove(path: string): string[] {
  const folder = folderOf(path)
  return folder === '' ? [] : [folder, ...foldersAbove(folder)]
}

export const notePath = (folder: string, title: string) =>
  folder === '' ? `${title}.md` : `${folder}/${title}.md`

const utf8Length = (text: string) => encodeURIComponent(text).replace(/%../g, '-').length

export function nameProblem(name: string): NameProblem | null {
  if (name.trim() === '') return 'empty'
  if (!name.isWellFormed() || REFUSED_CHARACTERS.test(name)) return 'character'
  if (RESERVED_ON_WINDOWS.test(name)) return 'reserved'
  if (name !== name.trim() || name.startsWith('.') || name.endsWith('.')) return 'edge'
  return utf8Length(name) > LONGEST_NAME ? 'long' : null
}

export function usableName(wanted: string, otherwise: string): string {
  const cleaned = wanted
    .replace(new RegExp(REFUSED_CHARACTERS, 'gu'), ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
  return nameProblem(cleaned) === null ? cleaned : otherwise
}

function firstFree(wanted: string, isFree: (name: string) => boolean): string {
  if (isFree(wanted)) return wanted
  let number = 2
  while (!isFree(`${wanted} ${number}`)) number += 1
  return `${wanted} ${number}`
}

export function freeTitle(wanted: string, folder: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map(folded))
  return firstFree(wanted, (title) => !names.has(folded(notePath(folder, title))))
}

export function freeName(wanted: string, extension: string, taken: Iterable<string>): string {
  const names = new Set([...taken].map(folded))
  return firstFree(wanted, (name) => !names.has(folded(name + extension))) + extension
}
