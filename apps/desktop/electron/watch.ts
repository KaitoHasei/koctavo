import { type FSWatcher, watch } from 'node:fs'

import { isNote } from '@app/core'

import type { Vault } from './vault.ts'

const QUIET = 150

export function watchVault(
  root: string,
  vault: Pick<Vault, 'refresh' | 'refreshNote'>,
  announce: (paths: string[]) => void,
): () => void {
  const touched = new Set<string>()
  let isEverything = false
  let timer: NodeJS.Timeout | undefined

  async function look(): Promise<void> {
    const notes = [...touched]
    const looks = isEverything ? [vault.refresh()] : notes.map((path) => vault.refreshNote(path))
    touched.clear()
    isEverything = false
    const changed = await Promise.all(looks.map((paths) => paths.catch(() => [])))
    if (changed.flat().length > 0) announce([...new Set(changed.flat())])
  }

  function notice(event: string, name: string | null): void {
    const path = name?.replaceAll('\\', '/') ?? null
    if (path?.split('/').some((part) => part.startsWith('.'))) return
    if (path !== null && isNote(path)) touched.add(path)
    else if (path !== null && event === 'change') return
    else isEverything = true
    clearTimeout(timer)
    timer = setTimeout(() => void look(), QUIET)
  }

  let watcher: FSWatcher | null = null
  try {
    watcher = watch(root, { recursive: true }, notice)
    watcher.on('error', () => watcher?.close())
  } catch {
    watcher = null
  }
  return () => {
    clearTimeout(timer)
    watcher?.close()
  }
}
