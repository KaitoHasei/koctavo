import { folderOf, titleOf } from '@app/core'

export interface Row {
  readonly kind: 'folder' | 'note' | 'picture'
  readonly path: string
  readonly name: string
  readonly level: number
}

const byName = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' })
const lastName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

function grouped(paths: readonly string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>()
  for (const path of paths) {
    const group = groups.get(folderOf(path))
    if (group) group.push(path)
    else groups.set(folderOf(path), [path])
  }
  return groups
}

export interface Shown {
  readonly folders: readonly string[]
  readonly notes: readonly string[]
  readonly pictures: readonly string[]
}

export function rowsOf(
  { folders, notes, pictures }: Shown,
  isOpen: (folder: string) => boolean,
): Row[] {
  const foldersIn = grouped(folders)
  const notesIn = grouped(notes)
  const picturesIn = grouped(pictures)
  const rows: Row[] = []
  const visit = (folder: string, level: number) => {
    const inside = (foldersIn.get(folder) ?? []).toSorted((a, b) =>
      byName.compare(lastName(a), lastName(b)),
    )
    for (const path of inside) {
      rows.push({ kind: 'folder', path, name: lastName(path), level })
      if (isOpen(path)) visit(path, level + 1)
    }
    const here = (notesIn.get(folder) ?? []).toSorted((a, b) =>
      byName.compare(titleOf(a), titleOf(b)),
    )
    for (const path of here) rows.push({ kind: 'note', path, name: titleOf(path), level })
    const beside = (picturesIn.get(folder) ?? []).toSorted((a, b) =>
      byName.compare(lastName(a), lastName(b)),
    )
    for (const path of beside) rows.push({ kind: 'picture', path, name: lastName(path), level })
  }
  visit('', 0)
  return rows
}
