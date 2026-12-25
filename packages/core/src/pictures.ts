import { folded, folderOf } from './names.ts'

const PICTURE = /\.(png|jpe?g|gif|webp)$/i
const byLengthThenName = (a: string, b: string) => a.length - b.length || a.localeCompare(b)

export const isPicture = (path: string) => PICTURE.test(path)

const lastName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

const LARGEST_FILE = 50 * 1024 * 1024

export const isTooLarge = (size: number) => size > LARGEST_FILE

const extensionOf = (path: string) => PICTURE.exec(path)?.[0] ?? ''

export const pictureTitle = (path: string) =>
  lastName(path).slice(0, lastName(path).length - extensionOf(path).length)

export function titleForPicture(path: string, typed: string): string {
  const extension = extensionOf(path)
  return folded(typed).endsWith(folded(extension))
    ? typed.slice(0, typed.length - extension.length)
    : typed
}

export function renamedPicture(path: string, title: string): string {
  const folder = folderOf(path)
  const name = title + extensionOf(path)
  return folder === '' ? name : `${folder}/${name}`
}

export function pictureFinder(
  pictures: Iterable<string>,
): (target: string, from: string) => string | null {
  const byName = new Map<string, string[]>()
  for (const path of pictures) {
    const name = folded(lastName(path))
    const same = byName.get(name)
    if (same) same.push(path)
    else byName.set(name, [path])
  }
  return (target, from) => {
    const wanted = folded(target)
    const candidates = (byName.get(lastName(wanted)) ?? []).filter((path) =>
      `/${folded(path)}`.endsWith(`/${wanted}`),
    )
    const folder = folderOf(from)
    const beside = folded(folder === '' ? target : `${folder}/${target}`)
    return (
      candidates.find((path) => folded(path) === beside) ??
      candidates.sort(byLengthThenName)[0] ??
      null
    )
  }
}

export const pictureFor = (target: string, from: string, pictures: Iterable<string>) =>
  pictureFinder(pictures)(target, from)
