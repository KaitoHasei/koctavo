import { createHash, randomUUID } from 'node:crypto'
import { open, readFile, rename, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

import { codeOf, Refusal } from './refusal.ts'

const HELD_BY_ANOTHER_PROGRAM = new Set(['EPERM', 'EBUSY', 'EACCES'])
const WAITS = [20, 50, 100, 200, 400]

export const versionOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

export async function patiently<T>(work: () => Promise<T>): Promise<T> {
  for (const pause of WAITS) {
    try {
      return await work()
    } catch (error) {
      if (!HELD_BY_ANOTHER_PROGRAM.has(codeOf(error) ?? '')) throw error
      await wait(pause)
    }
  }
  return work()
}

async function besides(path: string, bytes: Uint8Array, mode?: number): Promise<string> {
  const temporary = join(dirname(path), `.koctavo-${randomUUID()}.tmp`)
  const file = await open(temporary, 'wx', mode)
  try {
    await file.writeFile(bytes)
    await file.sync()
  } catch (error) {
    await file.close()
    await rm(temporary, { force: true })
    throw error
  }
  await file.close()
  return temporary
}

async function orRemove(path: string, work: () => Promise<void>): Promise<void> {
  try {
    await work()
  } catch (error) {
    await rm(path, { force: true })
    throw error
  }
}

const reserve = async (path: string) => (await open(path, 'wx')).close()

export async function replaceFile(
  path: string,
  base: string,
  compose: (stored: Uint8Array) => Uint8Array,
): Promise<Uint8Array> {
  const stored = await patiently(() => readFile(path))
  const wanted = compose(stored)
  if (stored.equals(wanted)) return wanted
  const { mode } = await stat(path)
  const temporary = await besides(path, wanted, mode)
  await orRemove(temporary, () =>
    patiently(async () => {
      if (versionOf(await readFile(path)) !== base) throw new Refusal('changed')
      await rename(temporary, path)
    }),
  )
  return wanted
}

export async function createFile(path: string, bytes: Uint8Array): Promise<void> {
  await reserve(path)
  await orRemove(path, async () => {
    const temporary = await besides(path, bytes)
    await orRemove(temporary, () => patiently(() => rename(temporary, path)))
  })
}

export async function moveFile(from: string, to: string): Promise<void> {
  await reserve(to)
  await orRemove(to, () => patiently(() => rename(from, to)))
}

export const recaseFile = (from: string, to: string) => patiently(() => rename(from, to))
