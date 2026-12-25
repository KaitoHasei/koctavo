import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FakeVault } from '../../shared/testing/fake-bridge'
import { Workspace } from './workspace'

let vault: FakeVault
let workspace: Workspace

const side = () => workspace.store.getState().focused
const now = () => ({ ...workspace.store.getState(), ...side().now })
const told = () => now().toasts.map(({ message }) => message)

beforeEach(async () => {
  vi.useFakeTimers()
  vault = new FakeVault({ 'a.md': 'one', 'b.md': 'see [[a]]', 'sub/c.md': '' })
  workspace = new Workspace(vault.bridge)
  await workspace.start()
  await workspace.open('a.md')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('what is typed', () => {
  it('is on the disk soon after the person pauses, written once', async () => {
    const write = vi.spyOn(vault.bridge, 'write')
    side().edit('one t')
    await vi.advanceTimersByTimeAsync(300)
    side().edit('one two')
    await vi.advanceTimersByTimeAsync(300)
    expect(vault.files.get('a.md')).toBe('one')
    await vi.advanceTimersByTimeAsync(100)
    expect(vault.files.get('a.md')).toBe('one two')
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('is saved every two seconds when the person never pauses', async () => {
    for (let key = 1; key <= 30; key += 1) {
      side().edit('x'.repeat(key))
      await vi.advanceTimersByTimeAsync(150)
    }
    expect(vault.files.get('a.md')?.length).toBeGreaterThanOrEqual(26)
  })

  it('during a rename is saved under the new name, without another key', async () => {
    const { rename } = vault.bridge
    vi.spyOn(vault.bridge, 'rename').mockImplementation(async (path, title) => {
      const renamed = await rename(path, title)
      side().edit('typed meanwhile')
      await workspace.save()
      return renamed
    })
    await workspace.rename('z')
    await vi.advanceTimersByTimeAsync(1000)
    expect(vault.files.get('z.md')).toBe('typed meanwhile')
    expect(now().note?.trouble).toBeNull()
  })

  it('is saved before another vault opens, and never goes into it', async () => {
    vault.files.set('a.md', 'one')
    const { files } = vault
    vault.next = new Map([['a.md', 'one']])
    const { chooseVault } = vault.bridge
    vi.spyOn(vault.bridge, 'chooseVault').mockImplementation(() => {
      expect(now().isChoosing).toBe(true)
      return chooseVault()
    })
    side().edit('mine')
    await workspace.chooseVault()
    expect(files.get('a.md')).toBe('mine')
    expect(vault.files.get('a.md')).toBe('one')
    expect(now()).toMatchObject({ note: null, isChoosing: false })
  })

  it('stays open when the person chooses no other vault', async () => {
    await workspace.chooseVault()
    expect(now().note?.path).toBe('a.md')
  })

  it('goes on being saved when typing goes on during a write', async () => {
    side().edit('1')
    const saved = workspace.save()
    side().edit('12')
    expect(await saved).toBe(true)
    expect(vault.files.get('a.md')).toBe('12')
  })

  it('is on the disk before another note opens, before the window closes', async () => {
    side().edit('mine')
    await workspace.open('b.md')
    expect(vault.files.get('a.md')).toBe('mine')
    side().edit('last')
    expect(await vault.save()).toBe(true)
    expect(vault.files.get('b.md')).toBe('last')
  })

  it('keeps the window and the note when the disk refuses, and is saved later', async () => {
    vault.isFull = true
    side().edit('mine')
    expect(await vault.save()).toBe(false)
    expect(await workspace.open('b.md')).toBe(false)
    expect(now().note).toMatchObject({ path: 'a.md', text: 'mine', trouble: { kind: 'disk' } })
    vault.isFull = false
    expect(await workspace.save()).toBe(true)
    expect(now().note?.trouble).toBeNull()
    expect(vault.files.get('a.md')).toBe('mine')
  })
})

describe('when another program changes the open note', () => {
  it('shows the new text if nothing was typed', async () => {
    vault.changeOutside('a.md', 'theirs')
    await workspace.settle()
    expect(now().note).toMatchObject({ text: 'theirs', revision: 1, trouble: null })
  })

  const meet = async (theirs = 'theirs') => {
    side().edit('mine')
    vault.changeOutside('a.md', theirs)
    await workspace.settle()
    expect(now().note).toMatchObject({ text: 'mine', trouble: { kind: 'changed' } })
    expect(vault.files.get('a.md')).toBe(theirs)
  }

  it('keeps both texts until the person chooses, and does not close meanwhile', async () => {
    await meet()
    side().edit('mine, more')
    await vi.advanceTimersByTimeAsync(1000)
    expect(vault.files.get('a.md')).toBe('theirs')
    expect(await vault.save()).toBe(false)
  })

  it('writes mine when I keep mine', async () => {
    await meet()
    expect(await side().keepMine()).toBe(true)
    expect(vault.files.get('a.md')).toBe('mine')
  })

  it('asks again when the file changed once more since', async () => {
    await meet()
    vault.files.set('a.md', 'theirs again')
    expect(await side().keepMine()).toBe(false)
    expect(now().note?.trouble).toMatchObject({ theirs: { text: 'theirs again' } })
    expect(vault.files.get('a.md')).toBe('theirs again')
  })

  it('takes theirs, or keeps mine beside it', async () => {
    await meet()
    await side().keepBoth((title) => `${title} mine`)
    expect(vault.files.get('a mine.md')).toBe('mine')
    expect(now().note).toMatchObject({ text: 'theirs', trouble: null })
    await meet('theirs too')
    side().takeTheirs()
    expect(now().note).toMatchObject({ text: 'theirs too', trouble: null })
  })

  it('sees no conflict when both hold the same text', async () => {
    side().edit('same')
    vault.changeOutside('a.md', 'same')
    await workspace.settle()
    expect(now().note).toMatchObject({ saved: 'same', trouble: null })
  })

  it('leaves a note open when its file cannot be read for a moment', async () => {
    vault.isLocked = true
    vault.changeOutside('a.md', 'theirs')
    await workspace.settle()
    expect(now().note).toMatchObject({ path: 'a.md', text: 'one' })
  })

  it('writes a note again beside one that took its name in another case', async () => {
    await workspace.open('sub/c.md')
    side().edit('mine')
    vault.files.set('sub/C.md', 'theirs')
    vault.changeOutside('sub/c.md', null)
    await workspace.settle()
    expect(now().note?.trouble).toEqual({ kind: 'gone' })
    expect(await side().recreate()).toBe(true)
    expect(now().note).toMatchObject({ path: 'sub/c 2.md', trouble: null })
    expect(vault.files.get('sub/c 2.md')).toBe('mine')
    expect(vault.files.get('sub/C.md')).toBe('theirs')
  })

  it('writes a note again at the top when its folder went with it', async () => {
    await workspace.open('sub/c.md')
    side().edit('mine')
    vault.changeOutside('sub/c.md', null)
    await workspace.settle()
    expect(await side().recreate()).toBe(true)
    expect(vault.files.get('c.md')).toBe('mine')
  })

  it('closes a note that is gone, unless it holds words not saved', async () => {
    vault.changeOutside('a.md', null)
    await workspace.settle()
    expect(now().note).toBeNull()
    expect(told()).toEqual([{ about: 'closed', title: 'a' }])
    await workspace.open('b.md')
    side().edit('mine')
    vault.changeOutside('b.md', null)
    await workspace.settle()
    expect(now().note).toMatchObject({ text: 'mine', trouble: { kind: 'gone' } })
    expect(await side().recreate()).toBe(true)
    expect(vault.files.get('b.md')).toBe('mine')
    expect(now().note?.trouble).toBeNull()
  })
})

describe('folders and pictures', () => {
  it('keeps the note open and its words when its folder is renamed', async () => {
    await workspace.open('sub/c.md')
    side().edit('mine [[sub/c]]')
    expect(await workspace.renameFolder('sub', 'new')).toBeNull()
    expect(now().note).toMatchObject({ path: 'new/c.md', text: 'mine [[c]]', trouble: null })
    expect(now().recent).toEqual(['new/c.md', 'a.md'])
    side().edit('more')
    await workspace.save()
    expect(vault.files.get('new/c.md')).toBe('more')
  })

  it('leaves alone a note outside the folder, and says why a name is refused', async () => {
    vault.folders.add('other')
    expect(await workspace.renameFolder('sub', 'other')).toBe('taken')
    await workspace.renameFolder('sub', 'new')
    expect(now().note).toMatchObject({ path: 'a.md', text: 'one' })
  })

  it('puts the last words in the bin with the folder, and closes the note', async () => {
    await workspace.open('sub/c.md')
    side().edit('last words')
    await workspace.discardFolder('sub')
    expect(vault.binned).toEqual(['last words'])
    expect(now().note?.path).toBe('a.md')
    expect(told()).toEqual([{ about: 'binned', title: 'sub' }])
    expect(now().vault?.folders).toEqual([])
  })

  it.each(['discard', 'discardFolder'] as const)(
    'keeps the words typed while the bin takes the note: %s',
    async (question) => {
      await workspace.open('sub/c.md')
      const answer = vault.bridge[question]
      vi.spyOn(vault.bridge, question).mockImplementation(async (path) => {
        const answered = await answer(path)
        side().edit('typed meanwhile')
        return answered
      })
      await (question === 'discard'
        ? workspace.discard('sub/c.md')
        : workspace.discardFolder('sub'))
      expect(now().note).toMatchObject({ text: 'typed meanwhile', trouble: { kind: 'gone' } })
      expect(await side().recreate()).toBe(true)
      expect([...vault.files.values()]).toContain('typed meanwhile')
    },
  )

  it('keeps a folder unfolded when it is renamed, and unfolds those above an opened note', async () => {
    workspace.unfold('sub', true)
    await workspace.renameFolder('sub', 'new')
    expect([...now().unfolded]).toEqual(['new'])
    workspace.unfoldAll(false)
    expect([...now().unfolded]).toEqual([])
    await workspace.open('new/c.md')
    expect([...now().unfolded]).toEqual(['new'])
  })

  it('saves the note before a picture takes its place, and closes a picture that is gone', async () => {
    vault.pictures.add('sub/p.png')
    side().edit('mine')
    await workspace.openPicture('sub/p.png')
    expect(vault.files.get('a.md')).toBe('mine')
    expect(now()).toMatchObject({ note: null, picture: 'sub/p.png' })
    await workspace.renameFolder('sub', 'new')
    expect(now().picture).toBe('new/p.png')
    vault.pictures.clear()
    await workspace.noticed([''])
    expect(now().picture).toBeNull()
  })
})

describe('notes and the links between them', () => {
  it('names the notes that link to the open one, as they change', async () => {
    expect(now().linksHere).toEqual(['b.md'])
    vault.changeOutside('b.md', 'no more')
    await workspace.settle()
    expect(now().linksHere).toEqual([])
  })

  it('opens what a link names, or creates it beside', async () => {
    await workspace.open('sub/c.md')
    await workspace.follow('A')
    expect(now().note?.path).toBe('a.md')
    await workspace.open('sub/c.md')
    await workspace.follow('New')
    expect(now().note?.path).toBe('sub/New.md')
    await workspace.follow('Sub/Other')
    expect(now().note?.path).toBe('sub/Other.md')
  })

  it('says which folder a link names when it is not there', async () => {
    await workspace.follow('nowhere/x')
    expect(now()).toMatchObject({ note: { path: 'a.md' } })
    expect(told()).toEqual([{ about: 'noFolder', title: 'nowhere' }])
  })

  it('renames with the words just typed, and follows the note', async () => {
    side().edit('me: [[a]]')
    expect(await workspace.rename('z')).toBeNull()
    expect(now().note).toMatchObject({ path: 'z.md', text: 'me: [[z]]', trouble: null })
    expect(vault.files.get('b.md')).toBe('see [[z]]')
    expect(await workspace.rename('b')).toBe('taken')
    expect(now().note?.path).toBe('z.md')
  })

  it('puts the last words in the bin with the note', async () => {
    side().edit('last words')
    await workspace.discard('a.md')
    expect(vault.binned).toEqual(['last words'])
    expect(now().note).toBeNull()
    expect(told()).toEqual([{ about: 'binned', title: 'a' }])
  })

  it('numbers an untitled note', async () => {
    await Promise.all([workspace.createUntitled('', 'New'), workspace.createUntitled('', 'New')])
    expect(now().note?.path).toBe('New 2.md')
  })
})

describe('files moved and added', () => {
  it('takes the open note along with the words just typed', async () => {
    side().edit('mine [[a]]')
    await workspace.move('a.md', 'sub')
    expect([...vault.files.keys()].sort()).toEqual(['b.md', 'sub/a.md', 'sub/c.md'])
    expect(now().note).toMatchObject({ path: 'sub/a.md', text: 'mine [[a]]', trouble: null })
    expect([...now().unfolded]).toEqual(['sub'])
    side().edit('more')
    await workspace.save()
    expect(vault.files.get('sub/a.md')).toBe('more')
    expect(vault.files.has('a.md')).toBe(false)
  })

  it('keeps what is typed while the disk moves the note', async () => {
    const { move } = vault.bridge
    vi.spyOn(vault.bridge, 'move').mockImplementation(async (path, folder) => {
      const moved = await move(path, folder)
      side().edit('typed meanwhile')
      await workspace.save()
      return moved
    })
    await workspace.move('a.md', 'sub')
    await vi.advanceTimersByTimeAsync(1000)
    expect(vault.files.get('sub/a.md')).toBe('typed meanwhile')
    expect(vault.files.has('a.md')).toBe(false)
    expect(now().note?.trouble).toBeNull()
  })

  it('takes two files at once whose names become the same', async () => {
    await workspace.addFiles('', [new File(['1'], 'x [1].md'), new File(['2'], 'x #1.md')])
    expect(told()).toEqual([{ about: 'added', count: 2 }])
    expect([vault.files.get('x 1.md'), vault.files.get('x 1 2.md')]).toEqual(['1', '2'])
  })

  it('shows the open note its link rewritten when a picture it shows is moved or renamed', async () => {
    vault.pictures.add('p.png')
    side().edit('![[p.png]]')
    expect(await workspace.renamePicture('p.png', 'q')).toBeNull()
    expect(now().note).toMatchObject({ text: '![[q.png]]', trouble: null })
    vault.pictures.add('r.png')
    expect(await workspace.renamePicture('q.png', 'r')).toBe('taken')
    await workspace.openPicture('q.png')
    await workspace.move('q.png', 'sub')
    expect(now().picture).toBe('sub/q.png')
  })

  it('says why a file did not move, and moves nothing while words cannot be saved', async () => {
    vault.files.set('sub/a.md', 'theirs')
    await workspace.move('a.md', 'sub')
    expect(told().at(-1)).toEqual({ about: 'problem', problem: 'taken', title: 'a' })
    vault.isFull = true
    side().edit('mine')
    const move = vi.spyOn(vault.bridge, 'move')
    await workspace.move('b.md', 'sub')
    expect(await workspace.renamePicture('p.png', 'q')).toBe('unsaved')
    expect(move).not.toHaveBeenCalled()
  })

  it('never reads a file too large to take, and names each one refused', async () => {
    const huge = new File(['x'], 'huge.png')
    Object.defineProperty(huge, 'size', { value: 51 * 1024 * 1024 })
    const read = vi.spyOn(huge, 'arrayBuffer')
    const latin = new File([new Uint8Array([0xe9, 0x20])], 'latin.md')
    const lost = new File([], 'lost.md')
    vi.spyOn(lost, 'arrayBuffer').mockRejectedValue(new Error('gone'))
    const unwanted = new File(['x'], 'x.svg')
    await workspace.addFiles('', [huge, latin, lost, unwanted, new File(['new'], 'a.md')])
    expect(read).not.toHaveBeenCalled()
    expect(told().at(-1)).toEqual({
      about: 'notAdded',
      files: [
        { title: 'huge.png', problem: 'too-large' },
        { title: 'latin.md', problem: 'not-text' },
        { title: 'lost.md', problem: 'gone' },
        { title: 'x.svg', problem: 'not-picture' },
      ],
    })
    expect(vault.files.get('a.md')).toBe('one')
    expect(vault.files.get('a 2.md')).toBe('new')
    expect(await side().addPicture(huge)).toBeNull()
    expect(read).not.toHaveBeenCalled()
  })
})

describe('switching vaults', () => {
  it('saves first, and does not switch when the words cannot be saved', async () => {
    const first = vault.files
    vault.vaults.set('D:/B', new Map([['a.md', 'other']]))
    const other = { path: 'D:/B', name: 'B', isOpen: false }
    vault.isFull = true
    side().edit('mine')
    await workspace.openVault(other)
    expect(vault.open).toBe('D:/Kho')
    expect(now().note?.text).toBe('mine')
    vault.isFull = false
    await workspace.openVault(other)
    expect(first.get('a.md')).toBe('mine')
    expect(vault.files.get('a.md')).toBe('other')
    expect(now()).toMatchObject({ note: null, isChoosing: false, vault: { name: 'B' } })
    expect(now().vaults.map(({ isOpen }) => isOpen)).toEqual([false, true])
  })

  it('does not take the open one off the app while its words cannot be saved', async () => {
    const open = { path: 'D:/Kho', name: 'Kho', isOpen: true }
    vault.isFull = true
    side().edit('mine')
    await workspace.forgetVault(open)
    expect([...vault.vaults.keys()]).toEqual(['D:/Kho'])
    expect(now().note?.text).toBe('mine')
    expect(told()).toEqual([])
    vault.isFull = false
    await workspace.forgetVault(open)
    expect(now()).toMatchObject({ vault: null, note: null, tabs: [], vaults: [] })
    expect(vault.files.get('a.md')).toBe('mine')
  })

  it('keeps everything open when another vault leaves the app', async () => {
    vault.vaults.set('D:/B', new Map())
    await workspace.forgetVault({ path: 'D:/B', name: 'B', isOpen: false })
    expect(now().note?.path).toBe('a.md')
    expect(told()).toEqual([{ about: 'forgotten', title: 'B' }])
  })

  it('stays, and names the vault, when it is no longer there', async () => {
    await workspace.openVault({ path: 'D:/Lost', name: 'Lost', isOpen: false })
    expect(told().at(-1)).toEqual({ about: 'problem', problem: 'gone', title: 'Lost' })
    expect(now().note?.path).toBe('a.md')
  })
})

describe('what the person is told', () => {
  it('is said for each thing done, a problem gone once another note opens', async () => {
    await workspace.createFolder('', 'new')
    await workspace.move('b.md', 'new')
    await workspace.renameFolder('new', 'old')
    await workspace.move('old/none.md', 'sub')
    expect(told()).toEqual([
      { about: 'folderCreated', title: 'new' },
      { about: 'moved', title: 'b', folder: 'new' },
      { about: 'renamed', title: 'old' },
      { about: 'problem', problem: 'gone', title: 'none' },
    ])
    await workspace.open('sub/c.md')
    expect(told().map(({ about }) => about)).toEqual(['folderCreated', 'moved', 'renamed'])
    const [first] = now().toasts
    workspace.dismiss(first?.id ?? 0)
    expect(told().map(({ about }) => about)).toEqual(['moved', 'renamed'])
  })

  it('never fills the screen, nor pushes a problem out for something done', async () => {
    await workspace.move('none.md', 'sub')
    await workspace.move('none.md', 'sub')
    expect(told()).toHaveLength(1)
    for (const name of ['1', '2', '3', '4', '5']) await workspace.createFolder('', name)
    expect(told()).toHaveLength(4)
    expect(told()[0]).toMatchObject({ about: 'problem' })
    expect(told().at(-1)).toEqual({ about: 'folderCreated', title: '5' })
  })
})

describe('the graph of links', () => {
  it('takes the place of the note once its words are saved, and leaves it to the next one', async () => {
    side().edit('mine [[b]]')
    expect(await workspace.showGraph()).toBe(true)
    expect(now()).toMatchObject({ note: null, picture: null, isGraph: true })
    expect(vault.files.get('a.md')).toBe('mine [[b]]')
    expect((await workspace.graph()).links).toHaveLength(1)
    await workspace.open('b.md')
    expect(now().isGraph).toBe(false)
    vault.pictures.add('p.png')
    await workspace.showGraph()
    await workspace.openPicture('p.png')
    expect(now().isGraph).toBe(false)
  })

  it('does not hide words that could not be saved', async () => {
    vault.isFull = true
    side().edit('mine')
    expect(await workspace.showGraph()).toBe(false)
    expect(now()).toMatchObject({ isGraph: false, note: { text: 'mine' } })
  })
})

describe('two halves', () => {
  const half = (at: number) => {
    const found = workspace.store.getState().sides[at]
    if (!found) throw new Error(`no half ${at}`)
    return found
  }
  const left = () => half(0)
  const right = () => half(1)
  const tabsOf = () =>
    workspace.store
      .getState()
      .sides.map(({ now: { tabs, active } }) =>
        tabs.map(({ id, kind, path }) => `${id === active ? '*' : ''}${path || kind}`),
      )

  it('start with the new one empty, where the next note opens, and are never three', async () => {
    workspace.split()
    expect(tabsOf()).toEqual([['*a.md'], []])
    expect(side()).toBe(right())
    await workspace.open('b.md')
    expect(tabsOf()).toEqual([['*a.md'], ['*b.md']])
    workspace.split()
    expect(tabsOf()).toHaveLength(2)
    expect(side()).toBe(left())
  })

  it('save what is typed in both, before the window closes too', async () => {
    workspace.split()
    await workspace.open('b.md')
    left().edit('left')
    right().edit('right')
    await vi.advanceTimersByTimeAsync(400)
    expect([vault.files.get('a.md'), vault.files.get('b.md')]).toEqual(['left', 'right'])
    left().edit('left again')
    expect(await vault.save()).toBe(true)
    expect(vault.files.get('a.md')).toBe('left again')
    vault.isFull = true
    left().edit('lost?')
    expect(await vault.save()).toBe(false)
    expect(left().now.note?.trouble).toEqual({ kind: 'disk' })
    expect(right().now.note?.trouble).toBeNull()
  })

  it('never hold one file twice: shown there it is gone to, a tab there comes over', async () => {
    await workspace.open('b.md')
    workspace.split()
    await workspace.open('b.md')
    expect(tabsOf()).toEqual([['a.md', '*b.md'], []])
    expect(side()).toBe(left())
    workspace.split()
    await workspace.open('a.md')
    expect(tabsOf()).toEqual([['*b.md'], ['*a.md']])
    await Promise.all([workspace.open('sub/c.md'), workspace.open('sub/c.md', 'text', left())])
    expect(tabsOf()).toEqual([['*b.md'], ['a.md', '*sub/c.md']])
  })

  it('take a note beside with its words and its tab, unless they cannot be saved', async () => {
    const [tab] = now().tabs
    side().edit('mine')
    vault.isFull = true
    expect(await workspace.openBeside({ kind: 'note', path: 'a.md' })).toBe(false)
    expect(tabsOf()).toEqual([['*a.md']])
    vault.isFull = false
    expect(await workspace.openBeside({ kind: 'note', path: 'a.md' })).toBe(true)
    expect(tabsOf()).toEqual([[], ['*a.md']])
    expect(now()).toMatchObject({ active: tab?.id, note: { text: 'mine' } })
    expect(vault.files.get('a.md')).toBe('mine')
    await workspace.openBeside({ kind: 'note', path: 'b.md' })
    expect(tabsOf()).toEqual([['*b.md'], ['*a.md']])
    expect(side()).toBe(left())
  })

  it('become one again with every tab, and stay two on words that cannot be saved', async () => {
    workspace.split()
    await workspace.open('b.md')
    await workspace.open('sub/c.md')
    side().edit('mine')
    vault.isFull = true
    expect(await workspace.closeSide(right())).toBe(false)
    expect(tabsOf()).toEqual([['*a.md'], ['b.md', '*sub/c.md']])
    vault.isFull = false
    expect(await workspace.closeSide(right())).toBe(true)
    expect(tabsOf()).toEqual([['*a.md', 'b.md', 'sub/c.md']])
    expect(vault.files.get('sub/c.md')).toBe('mine')
    expect(await workspace.closeSide(side())).toBe(false)
  })

  it('show what the closed one showed when the other was empty', async () => {
    workspace.split()
    await workspace.closeSide(left())
    expect(tabsOf()).toEqual([['*a.md']])
    expect(now().note?.path).toBe('a.md')
  })

  it('become one when the last tab of a half is closed', async () => {
    workspace.split()
    await workspace.open('b.md')
    await workspace.closeTab(now().active ?? 0)
    expect(tabsOf()).toEqual([['*a.md']])
    expect(now().note?.path).toBe('a.md')
  })

  it('both follow a rename, its links rewritten in the other half', async () => {
    workspace.split()
    await workspace.open('b.md')
    right().edit('typed [[a]]')
    workspace.focus(left())
    expect(await workspace.rename('z', left())).toBeNull()
    expect(left().now.note?.path).toBe('z.md')
    expect(right().now.note).toMatchObject({ text: 'typed [[z]]', trouble: null })
    expect(left().now.linksHere).toEqual(['b.md'])
    right().edit('no more')
    await workspace.save()
    await vi.advanceTimersByTimeAsync(0)
    expect(left().now.linksHere).toEqual([])
  })

  it('keep what is typed in one while the other is renamed, its link rewritten', async () => {
    workspace.split()
    await workspace.open('b.md')
    const { rename } = vault.bridge
    vi.spyOn(vault.bridge, 'rename').mockImplementation(async (path, title) => {
      const renamed = await rename(path, title)
      right().edit('see [[a]] more')
      await right().save()
      return renamed
    })
    await workspace.rename('z', left())
    expect(right().now.note).toMatchObject({ text: 'see [[z]] more', trouble: null })
    expect(vault.files.get('b.md')).toBe('see [[z]] more')
  })

  it('each notice their own file changed or gone, and leave the other alone', async () => {
    workspace.split()
    await workspace.open('b.md')
    left().edit('mine')
    vault.files.set('a.md', 'theirs')
    await workspace.noticed(['a.md'])
    expect(left().now.note?.trouble).toMatchObject({ kind: 'changed' })
    vault.changeOutside('b.md', null)
    await workspace.settle()
    expect(tabsOf()).toEqual([['*a.md'], []])
    await workspace.discard('a.md')
    expect(vault.files.get('a.md')).toBe('theirs')
  })

  it('are one again, and saved, when another vault opens', async () => {
    const { files } = vault
    workspace.split()
    await workspace.open('b.md')
    left().edit('left')
    right().edit('right')
    vault.next = new Map([['a.md', 'other']])
    await workspace.chooseVault()
    expect(tabsOf()).toEqual([[]])
    expect([files.get('a.md'), files.get('b.md')]).toEqual(['left', 'right'])
    expect(vault.files.get('a.md')).toBe('other')
  })
})

describe('tabs', () => {
  const shown = () =>
    now().tabs.map(({ id, kind, path }) => `${id === now().active ? '*' : ''}${path || kind}`)

  it('hold each file once, at the end, and show again what is open', async () => {
    vault.pictures.add('p.png')
    await workspace.noticed([''])
    await workspace.open('b.md')
    await workspace.openPicture('p.png')
    await workspace.showGraph()
    await workspace.open('a.md')
    expect(shown()).toEqual(['*a.md', 'b.md', 'p.png', 'graph'])
    const [, , picture] = now().tabs
    await workspace.showTab(picture?.id ?? 0)
    expect(now()).toMatchObject({ note: null, picture: 'p.png', isGraph: false })
    expect(shown()).toEqual(['a.md', 'b.md', '*p.png', 'graph'])
  })

  it('go round to the next and the one before', async () => {
    await workspace.open('b.md')
    await workspace.showNextTab(1)
    expect(shown()).toEqual(['*a.md', 'b.md'])
    await workspace.showNextTab(-1)
    expect(shown()).toEqual(['a.md', '*b.md'])
    await Promise.all([workspace.showNextTab(1), workspace.showNextTab(1)])
    expect(shown()).toEqual(['a.md', '*b.md'])
  })

  it('save the words before they close, and show the neighbour', async () => {
    await workspace.open('b.md')
    await workspace.open('sub/c.md')
    const [first, second, third] = now().tabs
    await workspace.showTab(second?.id ?? 0)
    side().edit('mine')
    await workspace.closeTab(second?.id ?? 0)
    expect(vault.files.get('b.md')).toBe('mine')
    expect(shown()).toEqual(['a.md', '*sub/c.md'])
    expect(now().note?.path).toBe('sub/c.md')
    await workspace.closeTab(first?.id ?? 0)
    expect(shown()).toEqual(['*sub/c.md'])
    await workspace.closeTab(third?.id ?? 0)
    expect(now()).toMatchObject({ tabs: [], active: null, note: null })
  })

  it('stay on words that cannot be saved, until they are given up', async () => {
    await workspace.open('b.md')
    vault.isFull = true
    side().edit('mine')
    const [first, second] = now().tabs
    expect(await workspace.closeTab(second?.id ?? 0)).toBe(false)
    expect(await workspace.showTab(first?.id ?? 0)).toBe(false)
    expect(await workspace.showGraph()).toBe(false)
    expect(shown()).toEqual(['a.md', '*b.md'])
    expect(now().note?.text).toBe('mine')
    await side().giveUp()
    expect(shown()).toEqual(['*a.md'])
    expect(vault.files.get('b.md')).toBe('see [[a]]')
  })

  it('follow their file when it moves, and go with it, taking no keyboard', async () => {
    await workspace.open('sub/c.md')
    await workspace.open('b.md')
    await workspace.renameFolder('sub', 'new')
    await workspace.move('b.md', 'new')
    expect(shown()).toEqual(['a.md', 'new/c.md', '*new/b.md'])
    await workspace.discard('new/c.md')
    expect(shown()).toEqual(['a.md', '*new/b.md'])
    await workspace.discard('new/b.md')
    expect(shown()).toEqual(['*a.md'])
    expect(now().note?.startsAt).toBe('nowhere')
    expect(told().at(-1)).toEqual({ about: 'binned', title: 'b' })
    vault.changeOutside('a.md', null)
    await workspace.settle()
    expect(now()).toMatchObject({ tabs: [], active: null, note: null })
  })

  it('keep a note whose file went with words not saved, and follow it when written again', async () => {
    await workspace.open('sub/c.md')
    side().edit('mine')
    vault.files.delete('sub/c.md')
    await workspace.noticed(['sub/c.md'])
    expect(shown()).toEqual(['a.md', '*sub/c.md'])
    expect(now().note).toMatchObject({ text: 'mine', trouble: { kind: 'gone' } })
    await side().recreate()
    expect(shown()).toEqual(['a.md', '*c.md'])
    expect(vault.files.get('c.md')).toBe('mine')
  })

  it('go past a neighbour that cannot be read', async () => {
    await workspace.open('b.md')
    await workspace.open('sub/c.md')
    vault.files.delete('b.md')
    await workspace.closeTab(now().active ?? 0)
    expect(now().note?.path).toBe('a.md')
    expect(shown()[0]).toBe('*a.md')
  })

  it('stay once for a title that was refused, then may be left', async () => {
    await workspace.open('b.md')
    const [first, second] = now().tabs
    expect(await workspace.rename('a')).toBe('taken')
    expect(await workspace.closeTab(second?.id ?? 0)).toBe(false)
    expect(await workspace.closeTab(first?.id ?? 0)).toBe(true)
    expect(await workspace.closeTab(second?.id ?? 0)).toBe(true)
  })

  it('are none in another vault', async () => {
    vault.next = new Map([['a.md', 'other']])
    await workspace.chooseVault()
    expect(now()).toMatchObject({ tabs: [], active: null })
  })
})
