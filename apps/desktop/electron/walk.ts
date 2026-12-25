import { readdir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'

import { isNote, isPicture } from '@app/core'

import { codeOf, Refusal } from './refusal.ts'

const AT_ONCE = 32
const LEFTOVER = /^\.koctavo-[\da-f-]{36}\.tmp$/

export interface Stamp {
  readonly modified: number
  readonly size: number
}

export interface Walked {
  readonly folders: string[]
  readonly pictures: string[]
  readonly notes: Map<string, Stamp>
  readonly unread: string[]
  readonly leftovers: string[]
}

const isGone = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes(codeOf(error) ?? '')

export async function inBatches<T>(items: readonly T[], work: (item: T) => Promise<void>) {
  for (let at = 0; at < items.length; at += AT_ONCE)
    await Promise.all(items.slice(at, at + AT_ONCE).map(work))
}

export async function stampOf(path: string): Promise<Stamp | null> {
  try {
    const { mtimeMs, size } = await stat(path)
    return { modified: mtimeMs, size }
  } catch (error) {
    if (isGone(error)) return null
    throw error
  }
}

async function entriesOf(root: string, folder: string, unread: string[]) {
  try {
    return await readdir(join(root, folder), { withFileTypes: true })
  } catch (error) {
    if (folder === '') throw error
    if (!isGone(error)) unread.push(folder)
    return []
  }
}

export async function walk(root: string): Promise<Walked> {
  const folders: string[] = []
  const pictures: string[] = []
  const found: string[] = []
  const unread: string[] = []
  const leftovers: string[] = []
  const waiting = ['']
  for (let folder = waiting.pop(); folder !== undefined; folder = waiting.pop()) {
    for (const entry of await entriesOf(root, folder, unread)) {
      const path = folder === '' ? entry.name : `${folder}/${entry.name}`
      if (LEFTOVER.test(entry.name)) leftovers.push(path)
      if (entry.name.startsWith('.')) continue
      if (entry.isDirectory()) {
        folders.push(path)
        waiting.push(path)
      } else if (entry.isFile() && isNote(path)) found.push(path)
      else if (entry.isFile() && isPicture(path)) pictures.push(path)
    }
  }
  const notes = new Map<string, Stamp>()
  await inBatches(found, async (path) => {
    try {
      const stamp = await stampOf(join(root, path))
      if (stamp) notes.set(path, stamp)
    } catch {
      unread.push(path)
    }
  })
  return { folders: folders.sort(), pictures: pictures.sort(), notes, unread, leftovers }
}

export async function placeInside(root: string, path: string): Promise<string> {
  const place = join(root, path)
  const real = await realpath(place)
  const way = relative(await realpath(root), real)
  if (way.startsWith('..') || isAbsolute(way)) throw new Refusal('gone')
  return place
}
