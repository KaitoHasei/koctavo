import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { answersFrom } from './questions.ts'
import { Session } from './session.ts'

let place: string
let root: string
let chosen: string | null
let sessions: Session[]
let announced: string[][]
let themes: string[]
let copied: string[]

function session(): Session {
  const opened = new Session({
    stateFile: join(place, 'state.json'),
    chooseFolder: () => Promise.resolve(chosen),
    discardFile: (path) => rm(path),
    announce: (paths) => announced.push(paths),
    applyTheme: (theme) => themes.push(theme),
    copyText: (text) => copied.push(text),
    listFonts: () => Promise.resolve(['Arial']),
  })
  sessions.push(opened)
  return opened
}

beforeEach(async () => {
  place = await mkdtemp(join(tmpdir(), 'koctavo-session-'))
  root = join(place, 'vault')
  chosen = root
  sessions = []
  announced = []
  themes = []
  copied = []
  await mkdir(join(root, 'sub'), { recursive: true })
  await writeFile(join(root, 'a.md'), 'a')
})

afterEach(async () => {
  for (const opened of sessions) opened.close()
  await rm(place, { recursive: true, force: true })
})

describe('the vault of a session', () => {
  it('is the one of last time', async () => {
    expect(await session().openLast()).toBeNull()
    await session().choose()
    expect((await session().openLast())?.list().notes).toEqual(['a.md'])
  })

  it('is none when the last one is gone, or what was remembered is damaged', async () => {
    await session().choose()
    await rm(root, { recursive: true })
    expect(await session().openLast()).toBeNull()
    await writeFile(join(place, 'state.json'), '{"vault": 4')
    expect(await session().openLast()).toBeNull()
    await writeFile(join(place, 'state.json'), '{"vault": 4}')
    expect(await session().openLast()).toBeNull()
  })

  it('stays when the person chooses no other', async () => {
    const opened = session()
    await opened.choose()
    chosen = null
    expect((await opened.choose())?.list().notes).toEqual(['a.md'])
  })
})

describe('the theme', () => {
  it('is applied, and kept beside the last vault', async () => {
    const opened = session()
    expect(await opened.theme()).toBe('system')
    await Promise.all([opened.choose(), opened.setTheme('dark')])
    expect(themes).toEqual(['dark'])
    expect(await session().theme()).toBe('dark')
    expect((await session().openLast())?.list().notes).toEqual(['a.md'])
  })

  it('is one of three, whoever asks', async () => {
    const ask = answersFrom(session())
    await expect(ask('setTheme', ['pink'])).rejects.toThrow()
    expect(themes).toEqual([])
    expect(await ask('theme', [])).toBe('system')
  })
})

describe('the language', () => {
  it('is Vietnamese until another is chosen, and is kept', async () => {
    const ask = answersFrom(session())
    expect(await ask('language', [])).toBe('vi')
    await ask('setLanguage', ['en'])
    expect(await answersFrom(session())('language', [])).toBe('en')
    await expect(ask('setLanguage', ['fr'])).rejects.toThrow()
    expect(await ask('language', [])).toBe('en')
  })
})

describe('the font', () => {
  it('is the one of the app until another is chosen, and is kept', async () => {
    const ask = answersFrom(session())
    expect(await ask('font', [])).toBe('')
    expect(await ask('fonts', [])).toEqual(['Arial'])
    await ask('setFont', ['Times New Roman'])
    await expect(ask('setFont', ['a\nb'])).rejects.toThrow()
    expect(await answersFrom(session())('font', [])).toBe('Times New Roman')
    await writeFile(join(place, 'state.json'), '{"font": 4}')
    expect(await answersFrom(session())('font', [])).toBe('')
  })
})

describe('what is kept', () => {
  it('is still read as the first version wrote it', async () => {
    await writeFile(join(place, 'state.json'), JSON.stringify({ vault: root, theme: 'dark' }))
    const opened = session()
    expect((await opened.openLast())?.list().notes).toEqual(['a.md'])
    expect(await opened.vaults()).toEqual([{ path: root, name: 'vault', isOpen: true }])
    expect(await opened.theme()).toBe('dark')
  })

  it('is never written over when it cannot be read', async () => {
    const state = join(place, 'state.json')
    await rm(state, { force: true })
    await mkdir(state)
    const opened = session()
    expect(await opened.language()).toBe('vi')
    await opened.setLanguage('en')
    expect(await readdir(place)).not.toContain('state.json.tmp')
  })

  it('holds the place of the window beside the rest, and leaves no other file', async () => {
    const window = {
      bounds: { x: -5, y: 6, width: 700, height: 800 },
      isMaximized: true,
      isFullScreen: false,
    }
    const opened = session()
    expect(await opened.windowPlace()).toBeNull()
    await Promise.all([
      opened.choose(),
      opened.keepWindowPlace(window),
      opened.setLanguage('en'),
      opened.setTheme('dark'),
    ])
    expect(await session().windowPlace()).toEqual(window)
    expect(JSON.parse(await readFile(join(place, 'state.json'), 'utf8'))).toEqual({
      vault: root,
      vaults: [root],
      theme: 'dark',
      language: 'en',
      font: '',
      window,
    })
    expect((await readdir(place)).sort()).toEqual(['state.json', 'vault'])
  })
})

describe('the vaults the person added', () => {
  let other: string

  beforeEach(async () => {
    other = join(place, 'other')
    await mkdir(other)
    await writeFile(join(other, 'b.md'), 'b')
  })

  const twoVaults = async () => {
    const opened = session()
    await opened.choose()
    chosen = other
    await opened.choose()
    return opened
  }

  it('are listed once each, and switched between, the last one opening next time', async () => {
    const opened = await twoVaults()
    await opened.choose()
    expect(await opened.vaults()).toEqual([
      { path: root, name: 'vault', isOpen: false },
      { path: other, name: 'other', isOpen: true },
    ])
    const ask = answersFrom(opened)
    expect(await ask('openVault', [root])).toMatchObject({ ok: true, value: { notes: ['a.md'] } })
    expect((await opened.vaults()).map(({ isOpen }) => isOpen)).toEqual([true, false])
    expect((await session().openLast())?.list().notes).toEqual(['a.md'])
  })

  it('are one when only the case of their path differs', async () => {
    const listed = root.toUpperCase()
    await writeFile(join(place, 'state.json'), JSON.stringify({ vaults: [listed] }))
    const opened = session()
    await opened.choose()
    expect(await opened.vaults()).toEqual([{ path: listed, name: 'VAULT', isOpen: true }])
  })

  it('are the only folders the window can open', async () => {
    const opened = session()
    await opened.choose()
    const ask = answersFrom(opened)
    expect(await ask('openVault', [other])).toEqual({ ok: false, problem: 'gone' })
    expect(opened.vault?.list().notes).toEqual(['a.md'])
    expect(await opened.vaults()).toHaveLength(1)
  })

  it('keep the open one open when the other is no longer there', async () => {
    const opened = await twoVaults()
    await rm(root, { recursive: true })
    const ask = answersFrom(opened)
    expect(await ask('openVault', [root])).toEqual({ ok: false, problem: 'gone' })
    expect(opened.vault?.list().notes).toEqual(['b.md'])
    expect((await session().openLast())?.list().notes).toEqual(['b.md'])
  })

  it('are made as a new folder where the person says, never over what is there', async () => {
    const opened = session()
    await opened.choose()
    const ask = answersFrom(opened)
    chosen = place
    expect(await ask('createVault', ['other'])).toEqual({ ok: false, problem: 'taken' })
    for (const name of ['', '..', 'a/b', 'C:\\x', 'con'])
      expect(await ask('createVault', [name])).toEqual({ ok: false, problem: 'name' })
    expect(opened.vault?.list().notes).toEqual(['a.md'])
    expect((await readdir(place)).sort()).toEqual(['other', 'state.json', 'vault'])
    expect(await ask('createVault', ['Sách'])).toMatchObject({
      ok: true,
      value: { name: 'Sách', notes: [] },
    })
    expect((await opened.vaults()).map(({ name }) => name)).toEqual(['vault', 'Sách'])
    chosen = null
    expect(await ask('createVault', ['Khác'])).toMatchObject({ value: { name: 'Sách' } })
    expect(await readdir(place)).not.toContain('Khác')
  })

  it('leave the app without losing a file, the open one too, which is then closed', async () => {
    const opened = await twoVaults()
    const ask = answersFrom(opened)
    expect(await ask('forgetVault', [other.toUpperCase()])).toEqual({ ok: true, value: null })
    expect((await opened.vaults()).map(({ path }) => path)).toEqual([root])
    expect(await ask('list', [])).toBeNull()
    expect(await ask('read', ['b.md'])).toEqual({ ok: false, problem: 'gone' })
    expect(await session().openLast()).toBeNull()
    await writeFile(join(other, 'late.md'), '')
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(announced).toEqual([])
    expect(await readFile(join(other, 'b.md'), 'utf8')).toBe('b')
    chosen = other
    await opened.choose()
    expect(await ask('forgetVault', [root])).toMatchObject({ ok: true, value: { name: 'other' } })
    expect((await opened.vaults()).map(({ path }) => path)).toEqual([other])
    expect(await readFile(join(root, 'a.md'), 'utf8')).toBe('a')
    expect(await ask('openVault', [root])).toEqual({ ok: false, problem: 'gone' })
  })
})

it('copies the text it is given', async () => {
  expect(await answersFrom(session())('copy', ['a'])).toBeNull()
  expect(copied).toEqual(['a'])
})

describe('watching', () => {
  it('announces what another program does, and not what the app wrote itself', async () => {
    const opened = session()
    const vault = await opened.choose()
    if (!vault) throw new Error('no vault')
    const { version } = await vault.read('a.md')
    await vault.write('a.md', 'mine', version)
    await writeFile(join(root, 'sub', 'b.md'), 'theirs')
    await vi.waitFor(
      () => {
        expect(announced.flat()).toContain('sub/b.md')
      },
      { timeout: 5000 },
    )
    expect(announced.flat()).not.toContain('a.md')
    await writeFile(join(root, 'a.md'), 'theirs now')
    await vi.waitFor(
      () => {
        expect(announced.flat()).toContain('a.md')
      },
      { timeout: 5000 },
    )
  })

  it('looks again when asked, for a disk that announces nothing', async () => {
    const opened = session()
    await opened.choose()
    opened.close()
    await writeFile(join(root, 'late.md'), '')
    await opened.lookAgain()
    expect(announced).toEqual([['late.md']])
  })
})

describe('the questions of the window', () => {
  it('are answered, a refusal as a value', async () => {
    const ask = answersFrom(session())
    expect(await ask('list', [])).toBeNull()
    expect(await ask('read', ['a.md'])).toEqual({ ok: false, problem: 'gone' })
    expect(await ask('chooseVault', [])).toMatchObject({
      ok: true,
      value: { name: 'vault', notes: ['a.md'] },
    })
    chosen = join(place, 'nowhere')
    expect(await ask('chooseVault', [])).toEqual({ ok: false, problem: 'gone' })
    expect(await ask('read', ['a.md'])).toMatchObject({ ok: true, value: { text: 'a' } })
    expect(await ask('follow', ['A', 'x.md'])).toBe('a.md')
    await ask('create', ['', 'b', '[[a]]'])
    expect(await ask('graph', [])).toEqual({ notes: ['a.md', 'b.md'], links: [[0, 1]] })
  })

  it.each([
    ['constructor', []],
    ['nope', []],
    [4, []],
    ['read', 'a.md'],
    ['read', []],
    ['read', [4]],
    ['read', ['a.md', 'more']],
    ['savePicture', ['a.md', 'text']],
  ])('are refused when they are not on the list or badly asked: %j %j', (name, given) => {
    const ask = answersFrom(session())
    expect(() => ask(name, given)).toThrow()
  })

  it('give a picture an address that holds any name', async () => {
    await writeFile(join(root, 'sub', 'ảnh #1.png'), '')
    const ask = answersFrom(session())
    await ask('chooseVault', [])
    const url = String(await ask('pictureUrl', ['ảnh #1.png', 'a.md']))
    expect(url.split('?')[0]).toBe(`app://vault/sub/${encodeURIComponent('ảnh #1.png')}`)
    await writeFile(join(root, 'sub', 'ảnh #1.png'), 'another picture')
    expect(await ask('pictureUrl', ['ảnh #1.png', 'a.md'])).not.toBe(url)
    await rm(join(root, 'sub', 'ảnh #1.png'))
    expect(await ask('pictureUrl', ['ảnh #1.png', 'a.md'])).toBeNull()
    expect(await ask('pictureUrl', ['none.png', 'a.md'])).toBeNull()
  })
})
