import { writeFileSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createFile, moveFile, patiently, replaceFile, versionOf } from './files.ts'

let folder: string
let note: string

const bytes = (text: string) => Buffer.from(text)
const contents = async () =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(folder)).map(async (name) => [
        name,
        await readFile(join(folder, name), 'utf8'),
      ]),
    ),
  ) as Record<string, string>

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'koctavo-files-'))
  note = join(folder, 'note.md')
  await writeFile(note, 'old')
})

afterEach(() => rm(folder, { recursive: true, force: true }))

describe('replacing a file', () => {
  it('writes the new text and leaves nothing else behind', async () => {
    await replaceFile(note, versionOf(bytes('old')), () => bytes('new'))
    expect(await contents()).toEqual({ 'note.md': 'new' })
  })

  it('refuses a write based on an older version and keeps the file', async () => {
    const write = replaceFile(note, versionOf(bytes('older')), () => bytes('new'))
    await expect(write).rejects.toMatchObject({ problem: 'changed' })
    expect(await contents()).toEqual({ 'note.md': 'old' })
  })

  it('refuses when another program wrote while it was preparing', async () => {
    const write = replaceFile(note, versionOf(bytes('old')), () => {
      writeFileSync(note, 'theirs')
      return bytes('new')
    })
    await expect(write).rejects.toMatchObject({ problem: 'changed' })
    expect(await contents()).toEqual({ 'note.md': 'theirs' })
  })

  it('agrees when the file already holds the text, whatever the version', async () => {
    await replaceFile(note, 'none', () => bytes('old'))
    expect(await contents()).toEqual({ 'note.md': 'old' })
  })

  it('does not bring back a file that is gone', async () => {
    await rm(note)
    await expect(
      replaceFile(note, versionOf(bytes('old')), () => bytes('new')),
    ).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await contents()).toEqual({})
  })
})

describe('a file held by another program', () => {
  const failing = (code: string, times: number) => {
    let tries = 0
    const work = () => {
      tries += 1
      return tries > times
        ? Promise.resolve(tries)
        : Promise.reject(Object.assign(new Error(code), { code }))
    }
    return { work, tries: () => tries }
  }

  it('is tried again until it is let go, and given up in the end', async () => {
    expect(await patiently(failing('EBUSY', 2).work)).toBe(3)
    await expect(patiently(failing('EPERM', 99).work)).rejects.toMatchObject({ code: 'EPERM' })
  })

  it('is not tried again when waiting cannot help', async () => {
    const { work, tries } = failing('ENOSPC', 99)
    await expect(patiently(work)).rejects.toMatchObject({ code: 'ENOSPC' })
    expect(tries()).toBe(1)
  })
})

describe('taking a name', () => {
  it('creates a file, and never over another', async () => {
    await createFile(join(folder, 'b.md'), bytes('b'))
    await expect(createFile(note, bytes('x'))).rejects.toMatchObject({ code: 'EEXIST' })
    expect(await contents()).toEqual({ 'note.md': 'old', 'b.md': 'b' })
  })

  it('moves a file, and never over another', async () => {
    await writeFile(join(folder, 'b.md'), 'b')
    await expect(moveFile(note, join(folder, 'b.md'))).rejects.toMatchObject({ code: 'EEXIST' })
    await moveFile(note, join(folder, 'c.md'))
    expect(await contents()).toEqual({ 'b.md': 'b', 'c.md': 'old' })
  })

  it('leaves no empty file when there was nothing to move', async () => {
    await expect(moveFile(join(folder, 'no.md'), join(folder, 'c.md'))).rejects.toThrow()
    expect(await contents()).toEqual({ 'note.md': 'old' })
  })
})
