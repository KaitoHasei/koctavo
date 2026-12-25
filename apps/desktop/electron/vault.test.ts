import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { answer } from './refusal.ts'
import { Vault } from './vault.ts'

const PNG = Buffer.from('\x89PNG\r\n\x1A\n rest', 'latin1')

let place: string
let root: string

async function put(path: string, content: string | Buffer): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true })
  await writeFile(join(root, path), content)
}

const stored = (path: string) => readFile(join(root, path), 'utf8')
const open = () => Vault.open(root, (path) => rm(path))
const problem = async (work: Promise<unknown>) => {
  const answered = await answer(() => work)
  return answered.ok ? null : answered.problem
}

function refuseAccess(folder: string): () => void {
  if (process.platform !== 'win32') {
    execFileSync('chmod', ['000', folder])
    return () => execFileSync('chmod', ['755', folder])
  }
  execFileSync('icacls', [folder, '/deny', '*S-1-1-0:(RX)'])
  return () => execFileSync('icacls', [folder, '/remove:d', '*S-1-1-0'])
}

beforeEach(async () => {
  place = await mkdtemp(join(tmpdir(), 'koctavo-vault-'))
  root = join(place, 'Ghi chú')
  await mkdir(root)
})

afterEach(() => rm(place, { recursive: true, force: true }))

describe('looking at a vault', () => {
  it('lists its notes and folders, and nothing hidden or foreign', async () => {
    await put('a.md', '')
    await put('sub/deep/b.md', '')
    await put('photo.png', PNG)
    await put('.git/c.md', '')
    await put('.koctavo-x.tmp', 'half')
    const listing = (await open()).list()
    expect(listing.name).toBe('Ghi chú')
    expect([...listing.notes].sort()).toEqual(['a.md', 'sub/deep/b.md'])
    expect([...listing.folders].sort()).toEqual(['sub', 'sub/deep'])
  })

  it('opens an empty folder', async () => {
    expect((await open()).list()).toMatchObject({ folders: [], notes: [] })
  })

  it('refuses a folder that is not there', async () => {
    await rm(root, { recursive: true })
    await expect(open()).rejects.toThrow()
  })

  it('opens without a folder it may not read, and does not take its notes for gone', async () => {
    await put('a.md', 'a')
    await put('shut/b.md', 'b')
    const before = await open()
    const allow = refuseAccess(join(root, 'shut'))
    try {
      expect((await open()).list().notes).toEqual(['a.md'])
      expect(await before.refresh()).toEqual([])
      expect([...before.list().notes].sort()).toEqual(['a.md', 'shut/b.md'])
    } finally {
      allow()
    }
  })

  it('hands to the bin what an old crash left half done, and nothing recent', async () => {
    const old = '.koctavo-00000000-0000-4000-8000-000000000001.tmp'
    const recent = '.koctavo-00000000-0000-4000-8000-000000000002.tmp'
    await put(`sub/${old}`, 'words')
    await put(recent, 'words')
    await utimes(join(root, 'sub', old), 1000, 1000)
    const binned: string[] = []
    await Vault.open(root, (path) => Promise.resolve(void binned.push(path)))
    expect(binned).toEqual([join(root, 'sub', old)])
  })

  it('does not follow a link that leads outside', async () => {
    await mkdir(join(place, 'outside'))
    await writeFile(join(place, 'outside', 'secret.md'), 'secret')
    await symlink(join(place, 'outside'), join(root, 'way-out'), 'junction')
    expect((await open()).list()).toMatchObject({ folders: [], notes: [] })
  })

  it('does not follow a folder replaced by a link after it was listed', async () => {
    await put('sub/a.md', 'mine')
    const vault = await open()
    await mkdir(join(place, 'outside'))
    await writeFile(join(place, 'outside', 'a.md'), 'secret')
    await rm(join(root, 'sub'), { recursive: true })
    await symlink(join(place, 'outside'), join(root, 'sub'), 'junction')
    expect(await problem(vault.read('sub/a.md'))).toBe('gone')
    expect(await problem(vault.create('sub', 'new', ''))).toBe('gone')
    expect(await readdir(join(place, 'outside'))).toEqual(['a.md'])
  })

  it('names what another program changed, added and took away, once', async () => {
    await put('a.md', 'a')
    await put('b.md', 'b')
    const vault = await open()
    await put('a.md', 'another')
    await put('new/c.md', '[[a]]')
    await rm(join(root, 'b.md'))
    expect((await vault.refresh()).sort()).toEqual(['', 'a.md', 'b.md', 'new/c.md'])
    expect(vault.linksTo('a.md')).toEqual(['new/c.md'])
    expect(await vault.refresh()).toEqual([])
  })

  it('sees a change that keeps the size of the file', async () => {
    await put('a.md', 'one')
    await utimes(join(root, 'a.md'), 1000, 1000)
    const vault = await open()
    await put('a.md', 'two')
    expect(await vault.refresh()).toEqual(['a.md'])
  })

  it('looks at one note when only that one was touched', async () => {
    await put('a.md', 'a')
    await put('b.md', 'b')
    const vault = await open()
    await put('a.md', 'another')
    await put('b.md', 'other too')
    expect(await vault.refreshNote('a.md')).toEqual(['a.md'])
    expect(vault.search('other too')).toEqual([])
    await rm(join(root, 'b.md'))
    expect(await vault.refreshNote('b.md')).toEqual(['b.md'])
    expect(vault.list().notes).toEqual(['a.md'])
  })
})

describe('reading and writing a note', () => {
  it('gives the text without its mark and endings, and puts them back', async () => {
    await put('a.md', '\uFEFFone\r\ntwo\r\n')
    const vault = await open()
    const { text, version } = await vault.read('a.md')
    expect(text).toBe('one\ntwo\n')
    await vault.write('a.md', 'one\ntwo\nba\n', version)
    expect(await stored('a.md')).toBe('\uFEFFone\r\ntwo\r\nba\r\n')
  })

  it('does not touch the file when nothing changed', async () => {
    await put('a.md', 'x\r\ny\n')
    await utimes(join(root, 'a.md'), 1000, 1000)
    const vault = await open()
    const { text, version } = await vault.read('a.md')
    expect(await vault.write('a.md', text, version)).toEqual({ version })
    expect((await stat(join(root, 'a.md'))).mtimeMs).toBe(1_000_000)
  })

  it('refuses a write based on an older version and keeps the file', async () => {
    await put('a.md', 'old')
    const vault = await open()
    const { version } = await vault.read('a.md')
    await put('a.md', 'theirs')
    expect(await problem(vault.write('a.md', 'mine', version))).toBe('changed')
    expect(await stored('a.md')).toBe('theirs')
  })

  it('takes writes one after another, each on the version before', async () => {
    await put('a.md', '')
    const vault = await open()
    const { version } = await vault.read('a.md')
    const first = await vault.write('a.md', '1', version)
    await vault.write('a.md', '12', first.version)
    expect(await stored('a.md')).toBe('12')
    expect(await vault.refresh()).toEqual([])
  })

  it('does not open, nor write over, a file that is not text', async () => {
    const bytes = Buffer.from([0x61, 0xff, 0x0d, 0x0a])
    await put('a.md', bytes)
    const vault = await open()
    expect(vault.list().notes).toEqual(['a.md'])
    expect(await problem(vault.read('a.md'))).toBe('not-text')
    expect(await problem(vault.write('a.md', 'x', ''))).toBe('not-text')
    expect(await readFile(join(root, 'a.md'))).toEqual(bytes)
  })

  it.each(['../out.md', 'sub/../a.md', 'C:/Windows/win.ini', 'a.md:stream', './a.md', 'A.MD', ''])(
    'knows no note called %j',
    async (path) => {
      await put('a.md', 'a')
      await writeFile(join(place, 'out.md'), 'out')
      const vault = await open()
      expect(await problem(vault.read(path))).toBe('gone')
      expect(await problem(vault.write(path, 'x', ''))).toBe('gone')
      expect(await problem(vault.discard(path))).toBe('gone')
      expect(await readFile(join(place, 'out.md'), 'utf8')).toBe('out')
    },
  )

  it('says a note is gone, and does not bring it back', async () => {
    await put('a.md', 'a')
    const vault = await open()
    const { version } = await vault.read('a.md')
    await rm(join(root, 'a.md'))
    expect(await problem(vault.write('a.md', 'b', version))).toBe('gone')
    expect(await readdir(root)).toEqual([])
  })
})

describe('creating a note', () => {
  it('writes it where it was asked, with its text', async () => {
    await put('sub/a.md', '')
    const vault = await open()
    expect(await vault.create('sub', 'Kế hoạch', '# x')).toEqual({ path: 'sub/Kế hoạch.md' })
    expect(await stored('sub/Kế hoạch.md')).toBe('# x')
    expect(vault.follow('kế hoạch', 'sub/a.md')).toBe('sub/Kế hoạch.md')
    expect(await vault.refresh()).toEqual([])
  })

  it('never replaces a file, in any case or encoding, even one not seen yet', async () => {
    const vault = await open()
    await put('Ế.md'.normalize('NFD'), 'theirs')
    expect(await problem(vault.create('', 'ế', 'mine'))).toBe('taken')
    expect(await readdir(root)).toHaveLength(1)
  })

  it('refuses a name the systems refuse, and a folder it does not know', async () => {
    const vault = await open()
    expect(await problem(vault.create('', 'a/b', ''))).toBe('name')
    expect(await problem(vault.create('', 'CON', ''))).toBe('name')
    expect(await problem(vault.create('..', 'a', ''))).toBe('gone')
    expect(await readdir(place)).toEqual(['Ghi chú'])
    await mkdir(join(root, '.git'))
    expect(await problem(vault.create('.git', 'a', ''))).toBe('gone')
    expect(await readdir(join(root, '.git'))).toEqual([])
  })
})

describe('renaming a note', () => {
  it('moves the file and rewrites the links to it, and touches no other file', async () => {
    await put('Old.md', 'me')
    await put('b.md', '\uFEFF[[Old]]\r\nx\n')
    await put('c.md', 'nothing')
    await utimes(join(root, 'c.md'), 1000, 1000)
    const vault = await open()
    expect(await vault.rename('Old.md', 'New')).toEqual({
      path: 'New.md',
      rewritten: ['b.md'],
      skipped: [],
    })
    expect((await readdir(root)).sort()).toEqual(['New.md', 'b.md', 'c.md'])
    expect(await stored('b.md')).toBe('\uFEFF[[New]]\r\nx\n')
    expect((await stat(join(root, 'c.md'))).mtimeMs).toBe(1_000_000)
    expect(vault.linksTo('New.md')).toEqual(['b.md'])
    expect(await vault.refresh()).toEqual([])
  })

  it('reads again what another program just wrote before it rewrites a link', async () => {
    await put('Old.md', '')
    await put('b.md', '[[Old]]')
    const vault = await open()
    await put('b.md', 'more words, then [[Old]]')
    await vault.rename('Old.md', 'New')
    expect(await stored('b.md')).toBe('more words, then [[New]]')
  })

  it('names the notes it could not rewrite, and leaves them', async () => {
    await put('Old.md', '')
    await put('b.md', '[[Old]]')
    await utimes(join(root, 'b.md'), 1000, 1000)
    const vault = await open()
    await put('b.md', '[[Old].')
    await utimes(join(root, 'b.md'), 1000, 1000)
    expect(await vault.rename('Old.md', 'New')).toEqual({
      path: 'New.md',
      rewritten: [],
      skipped: ['b.md'],
    })
    expect(await stored('b.md')).toBe('[[Old].')
  })

  it('never replaces another file', async () => {
    await put('a.md', 'a')
    await put('b.md', 'b')
    const vault = await open()
    expect(await problem(vault.rename('a.md', 'B'))).toBe('taken')
    expect([await stored('a.md'), await stored('b.md')]).toEqual(['a', 'b'])
  })

  it('never replaces a file whose name differs only by the encoding of an accent', async () => {
    await put('Ế.md'.normalize('NFD'), 'one')
    await put('Ế.md'.normalize('NFC'), 'two')
    const before = await readdir(root)
    const vault = await open()
    const work = vault.rename('Ế.md'.normalize('NFD'), 'Ế'.normalize('NFC'))
    if (before.length === 2) expect(await problem(work)).toBe('taken')
    else await work
    expect(await readdir(root)).toHaveLength(before.length)
  })

  it('rewrites the links a note has to itself', async () => {
    await put('Old.md', 'see [[Old]]')
    const vault = await open()
    expect(await vault.rename('Old.md', 'New')).toMatchObject({ rewritten: ['New.md'] })
    expect(await stored('New.md')).toBe('see [[New]]')
  })

  it('does not write its own links over what another program put in the note', async () => {
    await put('Old.md', '[[Old]] mine.')
    await utimes(join(root, 'Old.md'), 1000, 1000)
    const vault = await open()
    await put('Old.md', '[[Old]] their')
    await utimes(join(root, 'Old.md'), 1000, 1000)
    expect(await vault.rename('Old.md', 'New')).toMatchObject({ skipped: ['New.md'] })
    expect(await stored('New.md')).toBe('[[Old]] their')
  })

  it('takes a name typed with its extension, and the links still lead there', async () => {
    await put('Old.md', '')
    await put('b.md', '[[Old]]')
    const vault = await open()
    expect(await vault.rename('Old.md', 'Plan.md')).toMatchObject({ path: 'Plan.md' })
    expect(await stored('b.md')).toBe('[[Plan]]')
    expect(await vault.create('', 'New.md', '')).toEqual({ path: 'New.md' })
  })

  it('still announces what it noticed of another program on the way', async () => {
    await put('Old.md', '')
    await put('open.md', 'mine')
    const vault = await open()
    await put('open.md', 'theirs now')
    await vault.rename('Old.md', 'New')
    expect(await vault.refreshNote('open.md')).toEqual(['open.md'])
    expect(await vault.refresh()).toEqual([])
  })

  it('changes only the case of a name', async () => {
    await put('plan.md', 'x')
    const vault = await open()
    await vault.rename('plan.md', 'Plan')
    expect(await readdir(root)).toEqual(['Plan.md'])
    expect(vault.list().notes).toEqual(['Plan.md'])
    expect(await stored('Plan.md')).toBe('x')
  })

  it('refuses a bad name and a note that is gone', async () => {
    await put('a.md', 'a')
    const vault = await open()
    expect(await problem(vault.rename('a.md', 'a?'))).toBe('name')
    await rm(join(root, 'a.md'))
    expect(await problem(vault.rename('a.md', 'b'))).toBe('gone')
    expect(await readdir(root)).toEqual([])
  })
})

describe('folders', () => {
  it('are created where asked, empty ones listed too', async () => {
    await put('sub/a.md', '')
    const vault = await open()
    expect(await vault.createFolder('sub', 'Mới')).toEqual({ path: 'sub/Mới' })
    expect(await vault.create('sub/Mới', 'x', '')).toEqual({ path: 'sub/Mới/x.md' })
    expect(vault.list().folders).toEqual(['sub', 'sub/Mới'])
    expect(await vault.refresh()).toEqual([])
  })

  it('are refused a bad name, a taken one, and a place outside', async () => {
    await put('sub/a.md', '')
    const vault = await open()
    expect(await problem(vault.createFolder('', 'a/b'))).toBe('name')
    expect(await problem(vault.createFolder('', '..'))).toBe('name')
    expect(await problem(vault.createFolder('', 'SUB'))).toBe('taken')
    expect(await problem(vault.createFolder('..', 'x'))).toBe('gone')
    expect(await problem(vault.renameFolder('sub', '.git'))).toBe('name')
    expect(await problem(vault.renameFolder('', 'x'))).toBe('gone')
    expect(await problem(vault.discardFolder(''))).toBe('gone')
    expect(await readdir(place)).toEqual(['Ghi chú'])
    expect(await readdir(root)).toEqual(['sub'])
  })

  it('are renamed with all they hold, the links and pictures following', async () => {
    await put('old/a.md', 'me [[old/a]]')
    await put('old/deep/b.md', 'b')
    await put('old/p.png', PNG)
    await put('old/other.pdf', 'pdf')
    await put('c.md', '\uFEFF[[old/a]] ![[old/p.png]]\r\n')
    const vault = await open()
    const { path, rewritten, skipped } = await vault.renameFolder('old', 'new')
    expect([path, [...rewritten].sort(), skipped]).toEqual(['new', ['c.md', 'new/a.md'], []])
    expect(await stored('c.md')).toBe('\uFEFF[[a]] ![[new/p.png]]\r\n')
    expect(await stored('new/a.md')).toBe('me [[a]]')
    expect(await stored('new/other.pdf')).toBe('pdf')
    expect(vault.list()).toMatchObject({ folders: ['new', 'new/deep'], pictures: ['new/p.png'] })
    expect((await readdir(root)).sort()).toEqual(['c.md', 'new'])
    expect(await vault.refresh()).toEqual([])
  })

  it('never take the place of another, and may change only their case', async () => {
    await put('a/x.md', 'x')
    await put('b/y.md', 'y')
    const vault = await open()
    expect(await problem(vault.renameFolder('a', 'B'))).toBe('taken')
    await vault.renameFolder('a', 'A')
    expect((await readdir(root)).sort()).toEqual(['A', 'b'])
    expect([...vault.list().notes].sort()).toEqual(['A/x.md', 'b/y.md'])
  })

  it('write links that can be read back inside a folder no link can name', async () => {
    await put('old/M.md', '')
    await put('M.md', '')
    await put('b.md', '[[old/M]]')
    const vault = await open()
    expect(await vault.renameFolder('old', 'F')).toMatchObject({ skipped: [] })
    await put('C#/deep/M.md', '')
    await put('c.md', '[[deep/M]]')
    await vault.refresh()
    expect(await vault.renameFolder('C#/deep', 'far')).toEqual({
      path: 'C#/far',
      rewritten: ['c.md'],
      skipped: [],
    })
    expect(await stored('c.md')).toBe('[[far/M]]')
  })

  it('do not write links over what another program put in a note', async () => {
    await put('old/a.md', '')
    await put('c.md', '[[old/a]] mine.')
    await utimes(join(root, 'c.md'), 1000, 1000)
    const vault = await open()
    await put('c.md', '[[old/a]] their')
    await utimes(join(root, 'c.md'), 1000, 1000)
    expect(await vault.renameFolder('old', 'new')).toMatchObject({ skipped: ['c.md'] })
    expect(await stored('c.md')).toBe('[[old/a]] their')
  })

  it('go to the bin whole, and are kept when the bin refuses', async () => {
    await put('old/a.md', '')
    await put('old/p.png', PNG)
    await put('older/b.md', '')
    const binned: string[] = []
    let isRefusing = true
    const vault = await Vault.open(root, async (path) => {
      if (isRefusing) throw new Error('no')
      binned.push(path)
      await rm(path, { recursive: true })
    })
    expect(await problem(vault.discardFolder('old'))).toBe('disk')
    expect(vault.list().notes).toHaveLength(2)
    isRefusing = false
    await vault.discardFolder('old')
    expect(binned).toEqual([join(root, 'old')])
    expect(vault.list()).toMatchObject({ folders: ['older'], notes: ['older/b.md'], pictures: [] })
  })
})

describe('throwing a note away', () => {
  it('hands it to the bin and forgets it', async () => {
    await put('a.md', 'a')
    const binned: string[] = []
    const vault = await Vault.open(root, async (path) => {
      binned.push(path)
      await rm(path)
    })
    await vault.discard('a.md')
    expect(binned).toEqual([join(root, 'a.md')])
    expect(vault.list().notes).toEqual([])
  })

  it('keeps the note when the bin refuses it', async () => {
    await put('a.md', 'a')
    const vault = await Vault.open(root, () => Promise.reject(new Error('no bin here')))
    expect(await problem(vault.discard('a.md'))).toBe('disk')
    expect(vault.list().notes).toEqual(['a.md'])
    expect(existsSync(join(root, 'a.md'))).toBe(true)
  })
})

describe('pictures', () => {
  it('stores one beside its note, under a free name, and finds it from there', async () => {
    await put('sub/a.md', '')
    await put('sub/A.PNG', 'theirs')
    const vault = await open()
    expect(await vault.savePicture('sub/a.md', PNG)).toEqual({ name: 'a 2.png' })
    expect(await stored('sub/A.PNG')).toBe('theirs')
    expect(vault.picture('a 2.png', 'sub/a.md')).toBe('sub/a 2.png')
    expect(Buffer.from((await vault.readPicture('sub/a 2.png')) ?? [])).toEqual(PNG)
  })

  it('does not give a name a link cannot hold', async () => {
    await put('C#.md', '')
    const vault = await open()
    expect(await vault.savePicture('C#.md', PNG)).toEqual({ name: 'picture.png' })
  })

  it('refuses one that is too large, to store or to show', async () => {
    await put('a.md', '')
    const large = Buffer.alloc(50 * 1024 * 1024 + 1)
    PNG.copy(large)
    await put('large.png', large)
    const vault = await open()
    expect(await problem(vault.savePicture('a.md', large))).toBe('too-large')
    expect(await vault.readPicture('large.png')).toBeNull()
  })

  it('lists them, and announces one another program adds', async () => {
    await put('a.png', PNG)
    const vault = await open()
    expect(vault.list().pictures).toEqual(['a.png'])
    await put('b.webp', PNG)
    expect(await vault.refresh()).toEqual([''])
    expect(vault.list().pictures).toEqual(['a.png', 'b.webp'])
  })

  it('refuses what is no picture, and serves nothing but pictures', async () => {
    await put('a.md', 'words')
    const vault = await open()
    expect(await problem(vault.savePicture('a.md', Buffer.from('<svg/>')))).toBe('not-picture')
    expect(await vault.readPicture('a.md')).toBeNull()
    expect(await vault.readPicture('../x.png')).toBeNull()
    expect(await readdir(root)).toEqual(['a.md'])
  })
})

describe('pictures one by one', () => {
  it('are added where asked, under a name a link can hold, the type told by the bytes', async () => {
    await mkdir(join(root, 'sub'))
    const vault = await open()
    expect(await vault.addPicture('sub', 'Biển [1].jpeg', PNG)).toEqual({ path: 'sub/Biển 1.png' })
    expect(await vault.addPicture('sub', 'Biển [1].jpeg', PNG)).toEqual({
      path: 'sub/Biển 1 2.png',
    })
    expect(vault.list().pictures).toEqual(['sub/Biển 1.png', 'sub/Biển 1 2.png'])
    expect(await problem(vault.addPicture('sub', 'x.png', Buffer.from('<svg/>')))).toBe(
      'not-picture',
    )
    expect(await problem(vault.addPicture('../out', 'x.png', PNG))).toBe('gone')
    expect(await vault.addPicture('', '../../x.png', PNG)).toEqual({ path: 'x.png' })
    expect((await readdir(place)).sort()).toEqual(['Ghi chú'])
    expect((await readdir(root)).sort()).toEqual(['sub', 'x.png'])
  })

  it('are renamed with their extension kept, the links following', async () => {
    await put('sub/p.PNG', PNG)
    await put('sub/taken.png', 'theirs')
    await put('a.md', '![[p.PNG]] ![[sub/p.PNG|biển]]')
    const vault = await open()
    expect(await problem(vault.rename('sub/p.PNG', 'Taken'))).toBe('taken')
    expect(await problem(vault.rename('sub/p.PNG', 'a#b'))).toBe('name')
    expect(await vault.rename('sub/p.PNG', 'q')).toEqual({
      path: 'sub/q.PNG',
      rewritten: ['a.md'],
      skipped: [],
    })
    expect(await stored('a.md')).toBe('![[sub/q.PNG]] ![[sub/q.PNG|biển]]')
    expect(await stored('sub/taken.png')).toBe('theirs')
    expect(vault.list().pictures.toSorted()).toEqual(['sub/q.PNG', 'sub/taken.png'])
    expect(await vault.refresh()).toEqual([])
  })

  it('go to the bin, and are kept when the bin refuses', async () => {
    await put('p.png', PNG)
    let isRefusing = true
    const vault = await Vault.open(root, (path) =>
      isRefusing ? Promise.reject(new Error('no')) : rm(path),
    )
    expect(await problem(vault.discard('p.png'))).toBe('disk')
    expect(vault.list().pictures).toEqual(['p.png'])
    isRefusing = false
    await vault.discard('p.png')
    expect(vault.list().pictures).toEqual([])
    expect(await readdir(root)).toEqual([])
  })
})

describe('moving a file to another folder', () => {
  it('takes a note there, and every link still leads where it led', async () => {
    await put('a/n.md', '[[m]] ![[p.png]] me [[a/n]]')
    await put('a/m.md', '')
    await put('m.md', '')
    await put('a/p.png', PNG)
    await put('p.png', PNG)
    await put('c.md', '\uFEFF[[a/n]]\r\n')
    await mkdir(join(root, 'b'))
    const vault = await open()
    const { path, rewritten, skipped } = await vault.move('a/n.md', 'b')
    expect([path, rewritten.toSorted(), skipped]).toEqual(['b/n.md', ['b/n.md', 'c.md'], []])
    expect(await stored('b/n.md')).toBe('[[a/m]] ![[a/p.png]] me [[n]]')
    expect(await stored('c.md')).toBe('\uFEFF[[n]]\r\n')
    expect(existsSync(join(root, 'a/n.md'))).toBe(false)
    expect(await vault.refresh()).toEqual([])
  })

  it('takes a picture there and back to the top', async () => {
    await put('p.png', PNG)
    await put('c.md', '![[p.png]]')
    await mkdir(join(root, 'b'))
    const vault = await open()
    expect(await vault.move('p.png', 'b')).toMatchObject({ path: 'b/p.png' })
    expect(vault.picture('p.png', 'c.md')).toBe('b/p.png')
    expect(await vault.move('b/p.png', '')).toMatchObject({ path: 'p.png' })
    expect(vault.list().pictures).toEqual(['p.png'])
    expect((await readdir(root)).sort()).toEqual(['b', 'c.md', 'p.png'])
  })

  it('never replaces a file, and moves neither a folder nor out of the vault', async () => {
    await put('n.md', 'mine')
    await put('b/N.md', 'theirs')
    const vault = await open()
    expect(await problem(vault.move('n.md', 'b'))).toBe('taken')
    await put('c/n.md', 'theirs too')
    await vault.refresh()
    expect(await problem(vault.move('n.md', 'c'))).toBe('taken')
    expect(await stored('c/n.md')).toBe('theirs too')
    expect(await problem(vault.move('n.md', '..'))).toBe('gone')
    expect(await problem(vault.move('b', ''))).toBe('gone')
    expect(await stored('n.md')).toBe('mine')
    expect(await stored('b/N.md')).toBe('theirs')
    expect(await vault.move('n.md', '')).toEqual({ path: 'n.md', rewritten: [], skipped: [] })
  })
})
