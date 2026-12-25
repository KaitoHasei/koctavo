import { undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { FakeVault } from '../shared/testing/fake-bridge'
import { App } from './App'
import { changeLanguage, startLanguage } from './i18n'
import { Workspace } from './workspace/workspace'

beforeAll(async () => {
  await startLanguage('vi')
  Element.prototype.scrollIntoView = () => undefined
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    },
  )
})

async function show(files: Record<string, string>, isOpen = true) {
  const vault = new FakeVault(files, isOpen)
  const workspace = new Workspace(vault.bridge)
  render(<App workspace={workspace} isMac={false} />)
  await act(() => workspace.start())
  return { vault, workspace, person: userEvent.setup() }
}

const row = (name: string) => screen.findByRole('treeitem', { name })
const title = () => screen.findByRole('textbox', { name: 'Tên ghi chú' })

describe('the window', () => {
  it('asks for a folder first, then shows its notes', async () => {
    const { person } = await show({ 'a.md': '' }, false)
    expect(screen.getByRole('heading', { name: 'Koctavo' })).toBeInTheDocument()
    await person.click(screen.getByRole('button', { name: 'Chọn thư mục' }))
    expect(await row('a')).toBeInTheDocument()
  })

  it('creates, renames and discards a folder', async () => {
    const { vault, person } = await show({ 'f/x.md': 'x' })
    await person.click(screen.getByRole('button', { name: 'Thư mục mới' }))
    await person.type(await screen.findByRole('textbox', { name: 'Tên thư mục' }), 'F{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('đã có thư mục')
    await person.clear(screen.getByRole('textbox', { name: 'Tên thư mục' }))
    await person.type(screen.getByRole('textbox', { name: 'Tên thư mục' }), 'Mới{Enter}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(await row('Mới')).toBeInTheDocument()

    await person.pointer({ keys: '[MouseRight]', target: await row('f') })
    await person.click(await screen.findByRole('menuitem', { name: 'Đổi tên' }))
    expect(await screen.findByRole('textbox', { name: 'Tên thư mục' })).toHaveFocus()
    await person.keyboard('g{Enter}')
    await waitFor(() => {
      expect([...vault.files.keys()]).toEqual(['g/x.md'])
    })

    act(() => {
      screen.getByRole('treeitem', { name: 'g' }).focus()
    })
    await person.keyboard('{Delete}')
    const question = await screen.findByRole('alertdialog')
    expect(question).toHaveTextContent('1 ghi chú')
    expect(vault.files.size).toBe(1)
    await person.click(within(question).getByRole('button', { name: 'Chuyển vào thùng rác' }))
    await waitFor(() => {
      expect(vault.binned).toEqual(['x'])
    })
  })

  it('gives the keyboard its place back when a folder was named, or not', async () => {
    const { person } = await show({ 'f/x.md': '', 'g/y.md': '' })
    act(() => {
      screen.getByRole('treeitem', { name: 'g' }).focus()
    })
    await person.keyboard('{F2}')
    await screen.findByRole('dialog')
    await person.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.getByRole('treeitem', { name: 'g' })).toHaveFocus()
    })
    await person.keyboard('{F2}')
    await screen.findByRole('dialog')
    await person.keyboard('h{Enter}')
    await waitFor(() => {
      expect(screen.getByRole('treeitem', { name: 'h' })).toHaveFocus()
    })
  })

  it('writes a new note from a button that is only an icon, beside the open one', async () => {
    const { vault, person } = await show({ 'f/a.md': '' })
    await person.click(await row('f'))
    await person.click(await row('a'))
    await title()
    const button = screen.getByRole('button', { name: 'Viết ghi chú mới' })
    expect(button).toHaveTextContent(/^$/)
    expect(button).toHaveAttribute('title', 'Viết ghi chú mới (Ctrl+N)')
    await person.click(button)
    await waitFor(() => {
      expect(vault.files.has('f/Chưa đặt tên.md')).toBe(true)
    })
  })

  it('finds a note from a button that is only an icon, and names its shortcut', async () => {
    const { person } = await show({ 'a.md': '' })
    const button = screen.getByRole('button', { name: 'Tìm ghi chú' })
    expect(button).toHaveTextContent(/^$/)
    expect(button).toHaveAttribute('title', 'Tìm ghi chú (Ctrl+P)')
    expect(screen.getByRole('button', { name: 'Sơ đồ liên kết' })).toHaveTextContent(/^$/)
    await person.click(button)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('expands and collapses every folder', async () => {
    const { person } = await show({ 'a/b/c.md': '', 'd/e.md': '' })
    expect(screen.queryByRole('button', { name: 'Thu gọn mọi thư mục' })).toBeNull()
    await person.click(screen.getByRole('button', { name: 'Mở hết thư mục' }))
    expect(screen.queryByRole('button', { name: 'Mở hết thư mục' })).toBeNull()
    expect(screen.getAllByRole('treeitem').map((item) => item.title)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ])
    await person.click(await row('c'))
    await title()
    await person.click(screen.getByRole('button', { name: 'Thu gọn mọi thư mục' }))
    expect(screen.getAllByRole('treeitem').map((item) => item.title)).toEqual(['a', 'd'])
  })

  it('shows a picture of the vault in place of the note', async () => {
    const { vault, workspace, person } = await show({ 'a.md': '' })
    vault.pictures.add('p.png')
    await act(() => workspace.noticed(['']))
    await person.click(await row('p.png'))
    expect(await screen.findByRole('img', { name: 'p.png' })).toHaveAttribute(
      'src',
      'app://vault/p.png',
    )
    await person.click(await row('a'))
    expect(await title()).toHaveValue('a')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('changes the theme and shows which one is on', async () => {
    const { vault, person } = await show({})
    await person.click(screen.getByRole('button', { name: 'Giao diện' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Theo hệ thống' })).toBeChecked()
    await person.click(screen.getByRole('menuitemradio', { name: 'Tối' }))
    expect(vault.theme).toBe('dark')
    await person.click(screen.getByRole('button', { name: 'Giao diện' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Tối' })).toBeChecked()
  })

  it('says so when the vault is empty', async () => {
    await show({})
    expect(screen.getByText('Chưa có ghi chú. Viết dòng đầu tiên nhé.')).toBeInTheDocument()
  })

  it('greets when no note is open, and offers a note, a folder and a search', async () => {
    const { vault, person } = await show({ 'a.md': 'a' })
    expect(screen.getByRole('heading', { name: /^Chào buổi/ })).toBeInTheDocument()
    await person.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
    await screen.findByRole('dialog', { name: 'Tìm ghi chú theo tên hoặc nội dung' })
    await person.keyboard('{Escape}')
    await person.click(screen.getByRole('button', { name: 'Tạo thư mục' }))
    await person.type(await screen.findByRole('textbox', { name: 'Tên thư mục' }), 'Mới{Enter}')
    expect(await row('Mới')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    await person.click(screen.getByRole('button', { name: 'Tạo ghi chú' }))
    expect(await title()).toHaveFocus()
    expect(vault.files.has('Chưa đặt tên.md')).toBe(true)
    expect(screen.queryByRole('heading', { name: /^Chào buổi/ })).toBeNull()
  })

  it('writes the note of an empty half in that half, without a greeting', async () => {
    const { workspace, person } = await show({ 'a.md': 'a' })
    await person.click(await row('a'))
    await title()
    await person.click(screen.getByRole('button', { name: 'Chia đôi' }))
    expect(screen.queryByRole('heading', { name: /^Chào buổi/ })).toBeNull()
    await person.click(screen.getByRole('button', { name: 'Tạo ghi chú' }))
    await waitFor(() => {
      expect(workspace.store.getState().sides.map(({ now }) => now.note?.path)).toEqual([
        'a.md',
        'Chưa đặt tên.md',
      ])
    })
  })

  it('writes a new note whose name is ready to be typed', async () => {
    const { vault, person } = await show({})
    await person.keyboard('{Control>}n{/Control}')
    expect(await title()).toHaveFocus()
    await person.keyboard('Kế hoạch{Enter}')
    await waitFor(() => {
      expect([...vault.files.keys()]).toEqual(['Kế hoạch.md'])
    })
  })

  it('goes on in the text once the name is given, and again when its row is chosen', async () => {
    const { vault, person } = await show({ 'a.md': '' })
    await person.keyboard('{Control>}n{/Control}')
    await title()
    await person.keyboard('B{Enter}')
    await waitFor(() => {
      expect(vault.files.has('B.md')).toBe(true)
    })
    expect(await row('B')).toBeInTheDocument()
    const text = screen.getByRole('textbox', { name: 'Nội dung ghi chú' })
    expect(text).toHaveFocus()
    await person.click(await row('B'))
    await waitFor(() => {
      expect(text).toHaveFocus()
    })
  })

  it('opens the first note found when Enter comes before the results', async () => {
    const { vault, person } = await show({ 'a.md': 'đích', 'b.md': '' })
    const answer = vault.bridge.search
    vi.spyOn(vault.bridge, 'search').mockImplementation(async (query) => {
      await new Promise((resolve) => setTimeout(resolve, 80))
      return answer(query)
    })
    await person.keyboard('{Control>}p{/Control}')
    await person.type(await screen.findByRole('combobox'), 'dich{Enter}')
    expect(await title()).toHaveValue('a')
  })

  it('keeps a title half typed when another note is started', async () => {
    const { vault, person } = await show({})
    await person.keyboard('{Control>}n{/Control}')
    await title()
    await person.keyboard('My plan{Control>}n{/Control}')
    await waitFor(() => {
      expect([...vault.files.keys()]).toEqual(['My plan.md', 'Chưa đặt tên.md'])
    })
    await waitFor(async () => {
      expect(await title()).toHaveValue('Chưa đặt tên')
    })
    expect(await title()).toHaveFocus()
  })

  it('never puts the name of a new note on the one still shown', async () => {
    const { vault, person } = await show({ 'a.md': '' })
    await person.click(await row('a'))
    const { create } = vault.bridge
    let go: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      go = resolve
    })
    vi.spyOn(vault.bridge, 'create').mockImplementation(async (...given) => {
      await held
      return create(...given)
    })
    await title()
    await person.keyboard('{Control>}n{/Control}')
    expect(await title()).not.toHaveFocus()
    act(go)
    await waitFor(async () => {
      expect(await title()).toHaveValue('Chưa đặt tên')
    })
    expect(await title()).toHaveFocus()
  })

  it('leaves the keys of a menu to the menu', async () => {
    const { vault, person } = await show({ 'a.md': 'a', 'b.md': 'b' })
    await person.pointer({ keys: '[MouseRight]', target: await row('b') })
    await screen.findByRole('menu')
    await person.keyboard('{Delete}')
    expect(vault.binned).toEqual([])
    await person.click(screen.getByRole('menuitem', { name: 'Chuyển vào thùng rác' }))
    await waitFor(() => {
      expect(vault.binned).toEqual(['b'])
    })
    expect(screen.getByRole('status')).toHaveTextContent('“b” đã vào thùng rác.')
  })

  it('opens the menu of the row held by a finger, not of the row before', async () => {
    const { vault, person } = await show({ 'a.md': 'a', 'b.md': 'b' })
    await person.pointer({ keys: '[MouseRight]', target: await row('a') })
    await screen.findByRole('menu')
    await person.keyboard('{Escape}')
    await person.pointer({ keys: '[TouchA>]', target: await row('b') })
    await person.click(
      await screen.findByRole('menuitem', { name: 'Chuyển vào thùng rác' }, { timeout: 2000 }),
    )
    await waitFor(() => {
      expect(vault.binned).toEqual(['b'])
    })
  })

  it('gives the keyboard its row back when a menu is left', async () => {
    const { person } = await show({ 'a.md': '', 'b.md': '' })
    await person.pointer({ keys: '[MouseRight]', target: await row('b') })
    await screen.findByRole('menu')
    await person.keyboard('{Escape}')
    await waitFor(async () => {
      expect(await row('b')).toHaveFocus()
    })
  })

  it('goes to the name when a menu asks to rename, and stays there', async () => {
    const { person } = await show({ 'a.md': '', 'b.md': '' })
    await person.click(await row('b'))
    await title()
    await person.pointer({ keys: '[MouseRight]', target: await row('b') })
    await person.click(await screen.findByRole('menuitem', { name: 'Đổi tên' }))
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await title()).toHaveFocus()
  })

  it('takes no order while another vault is opening', async () => {
    const { vault, workspace, person } = await show({ 'a.md': 'a' })
    const { chooseVault } = vault.bridge
    let go: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      go = resolve
    })
    vi.spyOn(vault.bridge, 'chooseVault').mockImplementation(async () => {
      await held
      return chooseVault()
    })
    act(() => {
      void workspace.chooseVault()
    })
    expect(screen.getByRole('tree', { hidden: true }).closest('[inert]')).not.toBeNull()
    await person.keyboard('{Control>}n{/Control}{Control>}p{/Control}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => {
      go()
      await workspace.settle()
    })
    expect([...vault.files.keys()]).toEqual(['a.md'])
    expect((await row('a')).closest('[inert]')).toBeNull()
  })

  it('says so when a note cannot be shown, and still opens the others', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { person } = await show({ 'a.md': '', 'b.md': '' })
    vi.spyOn(EditorState, 'create').mockImplementationOnce(() => {
      throw new RangeError('broken')
    })
    await person.click(await row('a'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Không hiện được ghi chú này.')
    await person.click(await row('b'))
    expect(await title()).toHaveValue('b')
    quiet.mockRestore()
  })

  it('does not draw the tree again for each key', async () => {
    const { workspace, person } = await show({ 'a.md': '', 'b.md': '' })
    await person.click(await row('a'))
    await title()
    const compare = vi.spyOn(Intl.Collator.prototype, 'compare', 'get')
    const drawn = vi.fn()
    const watched = new MutationObserver(drawn)
    watched.observe(screen.getByRole('tree'), { subtree: true, childList: true, attributes: true })
    act(() => {
      workspace.store.getState().focused.edit('typed')
    })
    expect(compare).not.toHaveBeenCalled()
    expect(drawn).not.toHaveBeenCalled()
    compare.mockRestore()
  })

  it('says why a name is refused, and keeps the note', async () => {
    const { vault, person } = await show({ 'a.md': '', 'b.md': '' })
    await person.click(await row('a'))
    await person.clear(await title())
    await person.type(await title(), 'b{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('đã có tệp cùng tên')
    expect([...vault.files.keys()]).toEqual(['a.md', 'b.md'])
  })

  it('is walked and changed by keyboard', async () => {
    const { vault, person } = await show({ 'f/x.md': 'x', 'a.md': 'a' })
    act(() => {
      screen.getByRole('treeitem', { name: 'f' }).focus()
    })
    await person.keyboard('{ArrowRight}{ArrowDown}')
    expect(await row('x')).toHaveFocus()
    await person.keyboard('{ArrowDown}{Delete}')
    await waitFor(() => {
      expect(vault.binned).toEqual(['a'])
    })
    expect(screen.getByRole('status')).toHaveTextContent('“a” đã vào thùng rác.')
  })

  it('lists the notes that name this one, and opens them', async () => {
    const { person } = await show({ 'a.md': '', 'b.md': '[[a]]' })
    await person.click(await row('a'))
    const links = await screen.findByRole('region', { name: '1 ghi chú nhắc tới ghi chú này' })
    await person.click(within(links).getByRole('button', { name: 'b' }))
    expect(await title()).toHaveValue('b')
  })

  it('finds a note by its content without accents, or offers to write it', async () => {
    const { vault, person } = await show({ 'a.md': 'đi Đà Lạt', 'b.md': '' })
    await person.keyboard('{Control>}p{/Control}')
    const field = await screen.findByRole('combobox')
    await person.type(field, 'da lat')
    expect(await screen.findByRole('option', { name: /đi Đà Lạt/ })).toBeInTheDocument()
    await person.keyboard('{Enter}')
    expect(await title()).toHaveValue('a')
    await person.keyboard('{Control>}p{/Control}')
    await person.type(await screen.findByRole('combobox'), 'Mới')
    await screen.findByRole('option', { name: 'Viết ghi chú mới “Mới”' })
    await person.keyboard('{Enter}')
    await waitFor(() => {
      expect(vault.files.has('Mới.md')).toBe(true)
    })
  })

  it('shows both versions of a conflict and keeps both when asked', async () => {
    const { vault, workspace, person } = await show({ 'a.md': 'old' })
    await person.click(await row('a'))
    await title()
    act(() => {
      workspace.store.getState().focused.edit('mine')
      vault.changeOutside('a.md', 'theirs')
    })
    await person.click(await screen.findByRole('button', { name: 'Xem hai bản' }))
    const dialog = await screen.findByRole('dialog', { name: 'Hai bản của “a”' })
    expect(within(dialog).getByRole('region', { name: 'Bản bạn viết' })).toHaveTextContent('mine')
    expect(within(dialog).getByRole('region', { name: 'Bản trong thư mục' })).toHaveTextContent(
      'theirs',
    )
    await person.click(within(dialog).getByRole('button', { name: 'Giữ cả hai' }))
    await waitFor(() => {
      expect(Object.fromEntries(vault.files)).toEqual({
        'a.md': 'theirs',
        'a (bản của tôi).md': 'mine',
      })
    })
  })
})

const PNG = new File(['x'], 'p.png', { type: 'image/png' })

function carrying(files: File[] = [], folders: string[] = []) {
  const kept = new Map<string, string>()
  return {
    get types() {
      return [...kept.keys(), ...(files.length + folders.length > 0 ? ['Files'] : [])]
    },
    setData: (type: string, value: string) => kept.set(type, value),
    items: [
      ...files.map((file) => ({
        kind: 'file',
        getAsFile: () => file,
        webkitGetAsEntry: () => ({ isDirectory: false, name: file.name }),
      })),
      ...folders.map((name) => ({
        kind: 'file',
        getAsFile: () => new File([], name),
        webkitGetAsEntry: () => ({ isDirectory: true, name }),
      })),
    ],
    dropEffect: 'none',
    effectAllowed: 'all',
  }
}

describe('the main area split in two', () => {
  const panes = () => screen.getAllByRole('region', { name: 'Khung' })

  it('opens in the half last used, and goes to the note already shown', async () => {
    const { workspace, person } = await show({ 'a.md': 'a', 'b.md': 'b', 'c.md': '' })
    expect(screen.queryByRole('button', { name: 'Chia đôi' })).toBeNull()
    await person.click(await row('a'))
    await title()
    await person.click(screen.getByRole('button', { name: 'Chia đôi' }))
    expect(panes()).toHaveLength(2)
    expect(within(panes()[1] ?? document.body).getByText(/^Chọn một ghi chú/)).toBeVisible()
    await person.click(await row('b'))
    const [left, right] = panes()
    if (!left || !right) throw new Error('no halves')
    expect(await within(right).findByRole('textbox', { name: 'Tên ghi chú' })).toHaveValue('b')
    expect(within(left).getByRole('textbox', { name: 'Tên ghi chú' })).toHaveValue('a')

    await person.click(await row('a'))
    const text = within(left).getByRole('textbox', { name: 'Nội dung ghi chú' })
    await waitFor(() => {
      expect(text).toHaveFocus()
    })
    await person.click(await row('c'))
    await waitFor(() => {
      expect(within(left).getByRole('textbox', { name: 'Tên ghi chú' })).toHaveValue('c')
    })
    act(() => {
      within(right).getByRole('textbox', { name: 'Nội dung ghi chú' }).focus()
    })
    expect(workspace.store.getState().sides.indexOf(workspace.store.getState().focused)).toBe(1)
    await person.keyboard('{Control>}w{/Control}')
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Khung' })).toBeNull()
    })
  })

  it('takes the keyboard along when a link leads to the note of the other half', async () => {
    const { workspace, person } = await show({ 'a.md': 'a', 'b.md': '[[a]]' })
    await person.click(await row('a'))
    await title()
    await person.keyboard('{Control>}\\{/Control}')
    await person.click(await row('b'))
    const text = () => screen.getAllByRole('textbox', { name: 'Nội dung ghi chú' })
    await waitFor(() => {
      expect(text()[1]).toHaveFocus()
    })
    await person.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => {
      expect(text()[0]).toHaveFocus()
    })
    expect(workspace.store.getState().focused.now.note?.path).toBe('a.md')
  })

  it('names the note chosen in the tree where it is shown, in the other half', async () => {
    const { person } = await show({ 'a.md': 'a', 'b.md': 'b' })
    await person.click(await row('a'))
    await title()
    await person.keyboard('{Control>}\\{/Control}')
    await person.click(await row('b'))
    await waitFor(() => {
      expect(screen.getAllByRole('textbox', { name: 'Tên ghi chú' })).toHaveLength(2)
    })
    act(() => {
      screen.getByRole('treeitem', { name: 'a' }).focus()
    })
    await person.keyboard('{F2}')
    await waitFor(() => {
      expect(screen.getByDisplayValue('a')).toHaveFocus()
    })
  })
})

describe('files in the tree', () => {
  it('are dragged into a folder, onto a file of it, and back to the top', async () => {
    const { vault, person } = await show({ 'a.md': 'a', 'b.md': '[[a]]', 'f/x.md': '' })
    const drag = async (from: string, onto: HTMLElement) => {
      const dataTransfer = carrying()
      fireEvent.dragStart(await row(from), { dataTransfer })
      const isRefused = fireEvent.dragOver(onto, { dataTransfer })
      if (!isRefused) fireEvent.drop(onto, { dataTransfer })
      fireEvent.dragEnd(await row(from), { dataTransfer })
      return !isRefused
    }
    expect(await drag('a', await row('f'))).toBe(true)
    await waitFor(() => {
      expect([...vault.files.keys()].sort()).toEqual(['b.md', 'f/a.md', 'f/x.md'])
    })
    expect(await row('a')).toBeInTheDocument()
    expect(await drag('b', await row('x'))).toBe(true)
    await waitFor(() => {
      expect(vault.files.has('f/b.md')).toBe(true)
    })
    expect(await drag('b', await row('x'))).toBe(false)
    expect(await drag('b', screen.getByRole('navigation'))).toBe(true)
    await waitFor(() => {
      expect(vault.files.has('b.md')).toBe(true)
    })
    await person.click(await row('f'))
  })

  it('can be dragged, and folders cannot', async () => {
    const { vault, workspace } = await show({ 'a.md': '', 'f/x.md': '', 'g/y.md': '' })
    vault.pictures.add('p.png')
    await act(() => workspace.noticed(['']))
    expect(await row('a')).toHaveAttribute('draggable', 'true')
    expect(await row('p.png')).toHaveAttribute('draggable', 'true')
    expect(await row('f')).not.toHaveAttribute('draggable')
    const dataTransfer = carrying()
    fireEvent.dragStart(await row('f'), { dataTransfer })
    expect(fireEvent.dragOver(await row('g'), { dataTransfer })).toBe(true)
  })

  it('are taken from outside where they are dropped, a folder refused by name', async () => {
    const { vault } = await show({ 'f/x.md': '' })
    const note = new File(['\uFEFFchữ\r\n'], 'n.md')
    const dataTransfer = carrying([PNG, note, new File(['x'], 'a.exe')], ['Ảnh cũ'])
    fireEvent.dragOver(await row('f'), { dataTransfer })
    expect(dataTransfer.dropEffect).toBe('copy')
    fireEvent.drop(await row('f'), { dataTransfer })
    await waitFor(() => {
      expect(vault.files.get('f/n.md')).toBe('\uFEFFchữ\r\n')
    })
    expect([...vault.pictures]).toEqual(['f/p.png'])
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Chưa thêm được: Ảnh cũ, a.exe.')
    })
    expect(screen.getByRole('status')).toHaveTextContent('không kéo thả được thư mục')
    expect(await row('n')).toBeInTheDocument()
  })

  it('dropped on an open note go beside it, and never into its words', async () => {
    const { vault, person } = await show({ 'f/x.md': 'chữ' })
    await person.click(await row('f'))
    await person.click(await row('x'))
    const editor = await screen.findByRole('textbox', { name: 'Nội dung ghi chú' })
    const zip = new File(['PK'], 'a.zip')
    const read = vi.spyOn(FileReader.prototype, 'readAsText')
    const dataTransfer = carrying([new File(['theirs'], 'n.md'), zip], ['Cũ'])
    fireEvent.drop(editor, { dataTransfer: { ...dataTransfer, types: ['Files'] } })
    await waitFor(() => {
      expect(vault.files.get('f/n.md')).toBe('theirs')
    })
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Chưa thêm được: Cũ, a.zip.')
    })
    expect(read).not.toHaveBeenCalled()
    expect(EditorView.findFromDOM(editor)?.state.doc.toString()).toBe('chữ')
    read.mockRestore()
  })

  it('are moved from the menu, without a mouse', async () => {
    const { vault, person } = await show({ 'a.md': 'a', 'f/x.md': '' })
    await person.pointer({ keys: '[MouseRight]', target: await row('a') })
    ;(await screen.findByRole('menuitem', { name: 'Chuyển tới' })).focus()
    await person.keyboard('{ArrowRight}')
    expect(screen.queryByRole('menuitem', { name: 'Ngoài cùng của kho' })).toBeNull()
    await screen.findByRole('menuitem', { name: 'f' })
    await person.keyboard('{Enter}')
    await waitFor(() => {
      expect([...vault.files.keys()].sort()).toEqual(['f/a.md', 'f/x.md'])
    })
    await waitFor(async () => {
      expect(await row('a')).toHaveFocus()
    })
  })
})

describe('a picture', () => {
  it('is added to a folder from its menu, renamed and thrown away', async () => {
    const { vault, person } = await show({ 'f/x.md': '![[p.png]]' })
    await person.pointer({ keys: '[MouseRight]', target: await row('f') })
    await person.click(await screen.findByRole('menuitem', { name: 'Thêm ảnh vào thư mục này' }))
    await person.upload(
      document.querySelector<HTMLInputElement>('input[type=file]') ?? document.body,
      PNG,
    )
    await person.click(await row('p.png'))
    await screen.findByRole('img', { name: 'p.png' })
    await person.keyboard('{F2}')
    const name = await screen.findByRole('textbox', { name: 'Tên ảnh' })
    expect(name).toHaveValue('p')
    await person.clear(name)
    await person.type(name, 'Biển{Enter}')
    expect(await screen.findByRole('img', { name: 'Biển.png' })).toBeInTheDocument()
    expect([...vault.pictures]).toEqual(['f/Biển.png'])
    expect(vault.files.get('f/x.md')).toBe('![[f/Biển.png]]')
    await waitFor(async () => {
      expect(await row('Biển.png')).toHaveFocus()
    })
    await person.keyboard('{Delete}')
    await waitFor(() => {
      expect(screen.queryByRole('img')).toBeNull()
    })
    expect([...vault.pictures]).toEqual([])
    expect(screen.getByRole('status')).toHaveTextContent('“Biển.png” đã vào thùng rác.')
  })

  it('shown in a note goes when its file does, and comes when it does', async () => {
    const { vault, workspace, person } = await show({ 'a.md': 'chữ\n\n![[p.png]]' })
    vi.spyOn(vault.bridge, 'pictureUrl').mockImplementation((target) =>
      Promise.resolve(vault.pictures.has(target) ? `app://vault/${target}` : null),
    )
    await person.click(await row('a'))
    expect(await screen.findByText('Không thấy ảnh: p.png')).toBeInTheDocument()
    vault.pictures.add('p.png')
    await act(() => workspace.noticed(['']))
    expect(await screen.findByRole('img', { name: 'p.png' })).toBeInTheDocument()
    await act(() => workspace.discard('p.png'))
    expect(await screen.findByText('Không thấy ảnh: p.png')).toBeInTheDocument()
  })
})

describe('several vaults', () => {
  const menu = async (person: ReturnType<typeof userEvent.setup>) => {
    await person.click(screen.getByRole('button', { name: /Đổi kho/ }))
    await screen.findByRole('menu')
  }

  it('are added, switched between, and taken off the list', async () => {
    const { vault, person } = await show({ 'a.md': 'a' })
    vault.next = new Map([['b.md', 'b']])
    await menu(person)
    await person.click(screen.getByRole('menuitem', { name: 'Thêm kho từ thư mục' }))
    expect(await row('b')).toBeInTheDocument()
    expect(screen.queryByRole('treeitem', { name: 'a' })).toBeNull()

    await menu(person)
    expect(screen.getByRole('menuitemradio', { name: 'Kho 2' })).toBeChecked()
    await person.click(screen.getByRole('menuitemradio', { name: 'Kho' }))
    expect(await row('a')).toBeInTheDocument()

    await menu(person)
    screen.getByRole('menuitem', { name: 'Gỡ kho khỏi ứng dụng' }).focus()
    await person.keyboard('{ArrowRight}')
    await screen.findByRole('menuitem', { name: 'Kho 2' })
    await person.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Các tệp của kho vẫn nguyên')
    })
    expect([...vault.vaults.keys()]).toEqual(['D:/Kho'])
  })

  it('are created from a name, a taken one refused beside it', async () => {
    const { vault, person } = await show({ 'a.md': 'a' })
    await menu(person)
    await person.click(screen.getByRole('menuitem', { name: 'Tạo kho mới' }))
    await person.type(await screen.findByRole('textbox', { name: 'Tên kho' }), 'Kho{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('cùng tên')
    expect(await screen.findByRole('treeitem', { name: 'a', hidden: true })).toBeInTheDocument()
    await person.clear(screen.getByRole('textbox', { name: 'Tên kho' }))
    await person.type(screen.getByRole('textbox', { name: 'Tên kho' }), 'Sách{Enter}')
    expect(await screen.findByText('Chưa có ghi chú. Viết dòng đầu tiên nhé.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect([...vault.vaults.keys()]).toEqual(['D:/Kho', 'D:/Sách'])
  })

  it('are created from the first screen', async () => {
    const { person } = await show({}, false)
    await person.click(screen.getByRole('button', { name: 'Tạo kho mới' }))
    await person.type(await screen.findByRole('textbox', { name: 'Tên kho' }), 'Sách{Enter}')
    expect(await screen.findByRole('button', { name: /^Sách/ })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('leave the app even when open, back to the first screen, their words saved', async () => {
    const { vault, workspace, person } = await show({ 'a.md': 'a' })
    await person.click(await row('a'))
    await title()
    act(() => {
      workspace.store.getState().focused.edit('mine')
    })
    await person.click(screen.getByRole('button', { name: 'Cài đặt' }))
    await person.click(await screen.findByRole('tab', { name: 'Kho' }))
    await person.click(screen.getByRole('button', { name: 'Gỡ “Kho” khỏi ứng dụng' }))
    expect(await screen.findByRole('button', { name: 'Chọn thư mục', hidden: true })).toBeVisible()
    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent('Đã gỡ “Kho”')
    expect(vault.files.get('a.md')).toBe('mine')
    expect(vault.vaults.size).toBe(0)
  })

  it('are offered when the last one cannot be opened', async () => {
    const { vault, workspace, person } = await show({}, false)
    vault.vaults.set('E:/Sách', new Map([['s.md', '']]))
    vault.vaults.set('E:/Mất', new Map())
    await act(() => workspace.start())
    await person.click(screen.getByRole('button', { name: 'Gỡ “Mất” khỏi ứng dụng' }))
    await waitFor(() => {
      expect(screen.queryByText('Mất')).toBeNull()
    })
    await person.click(screen.getByRole('button', { name: /^Sách/ }))
    expect(await row('s')).toBeInTheDocument()
  })
})

describe('the settings', () => {
  it('change the language at once, in an open note too, and lose nothing typed', async () => {
    const { vault, person } = await show({ 'a.md': '- [ ] việc\n\nchữ' })
    await person.click(await row('a'))
    const editor = await screen.findByRole('textbox', { name: 'Nội dung ghi chú' })
    const view = EditorView.findFromDOM(editor)
    act(() => {
      view?.dispatch({ changes: { from: 0, insert: 'mới\n' }, userEvent: 'input.type' })
    })
    await person.click(screen.getByRole('button', { name: 'Cài đặt' }))
    expect(await screen.findByRole('tabpanel', { name: 'Chung' })).not.toHaveTextContent(
      /cửa sổ|toàn màn hình/i,
    )
    await person.click(await screen.findByRole('button', { name: 'Ngôn ngữ: Tiếng Việt' }))
    expect(await screen.findByRole('menuitemradio', { name: 'Tiếng Việt' })).toBeChecked()
    await person.click(screen.getByRole('menuitemradio', { name: 'English' }))
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
    expect(vault.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    await person.keyboard('{Control>}p{/Control}')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await person.click(screen.getByRole('button', { name: 'Close' }))
    expect(await screen.findByRole('textbox', { name: 'Note text' })).toBe(editor)
    expect(view?.state.doc.toString()).toBe('mới\n- [ ] việc\n\nchữ')
    expect(await screen.findByRole('checkbox', { name: 'Done' })).toBeInTheDocument()
    act(() => {
      if (view) undo(view)
    })
    expect(view?.state.doc.toString()).toBe('- [ ] việc\n\nchữ')
    await act(() => changeLanguage('vi'))
    expect(await screen.findByRole('checkbox', { name: 'Xong' })).toBeInTheDocument()
  })

  it('offer the fonts of the machine, found by typing, and the one of the app again', async () => {
    const { vault, person } = await show({})
    const applied = () => document.documentElement.style.getPropertyValue('--app-font')
    await person.click(screen.getByRole('button', { name: 'Cài đặt' }))
    await person.click(await screen.findByRole('tab', { name: 'Giao diện' }))
    await person.click(screen.getByRole('button', { name: 'Phông chữ: Phông của Koctavo' }))
    expect(await screen.findAllByRole('option')).toHaveLength(4)
    await person.type(screen.getByRole('combobox', { name: 'Tìm phông chữ' }), 'zzz')
    expect(screen.getByText('Không có phông nào tên như vậy.')).toBeInTheDocument()
    await person.keyboard('{Enter}')
    expect(vault.font).toBe('')
    await person.clear(screen.getByRole('combobox', { name: 'Tìm phông chữ' }))
    await person.keyboard('a{ArrowDown}{ArrowDown}{ArrowDown}{Enter}')
    expect(vault.font).toBe('Verdana')
    expect(applied()).toBe('"Verdana", var(--brand-font-sans)')
    await person.click(await screen.findByRole('button', { name: 'Phông chữ: Verdana' }))
    expect(await screen.findByRole('option', { name: 'Verdana' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await person.click(screen.getByRole('option', { name: 'Phông của Koctavo' }))
    expect(vault.font).toBe('')
    expect(applied()).toBe('')
  })

  it('offer the theme too', async () => {
    const { vault, person } = await show({})
    await person.click(screen.getByRole('button', { name: 'Cài đặt' }))
    await person.click(await screen.findByRole('tab', { name: 'Giao diện' }))
    await person.click(await screen.findByRole('radio', { name: 'Tối' }))
    expect(vault.theme).toBe('dark')
    expect(screen.getByRole('radio', { name: 'Tối' })).toBeChecked()
  })

  it('are walked by keyboard, and open or forget a vault', async () => {
    const { vault, workspace, person } = await show({ 'a.md': '' })
    vault.vaults.set('D:/B', new Map([['b.md', '']]))
    vault.vaults.set('D:/C', new Map())
    await act(() => workspace.start())
    await person.click(screen.getByRole('button', { name: 'Cài đặt' }))
    const general = await screen.findByRole('tab', { name: 'Chung' })
    act(() => {
      general.focus()
    })
    await person.keyboard('{ArrowDown}{ArrowDown}')
    expect(screen.getByRole('tab', { name: 'Kho' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Đang mở')).toBeInTheDocument()
    await person.click(screen.getByRole('button', { name: 'Gỡ “C” khỏi ứng dụng' }))
    const status = screen.getByRole('status')
    await waitFor(() => {
      expect(status).toHaveTextContent('Đã gỡ “C” khỏi ứng dụng')
    })
    const close = within(status).getByRole('button', { name: 'Đóng' })
    await new Promise((resolve) => setTimeout(resolve))
    fireEvent.pointerDown(close)
    fireEvent.click(close)
    expect(status).toHaveTextContent(/^$/)
    expect(screen.getByRole('dialog', { name: 'Cài đặt' })).toBeInTheDocument()
    await person.click(screen.getByRole('button', { name: 'Mở “B”' }))
    expect(await row('b')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('a toast', () => {
  it('goes by itself once read, but not while it is held, and a problem stays', async () => {
    const { workspace } = await show({ 'a.md': '', 'f/x.md': '' })
    vi.useFakeTimers()
    try {
      await act(() => workspace.discard('a.md'))
      await act(() => workspace.discard('none.md'))
      await act(() => workspace.move('none.md', 'f'))
      const toasts = () => screen.getAllByRole('listitem')
      const done = toasts()[0]
      if (!done) throw new Error('no toast')
      expect(toasts().map((one) => one.dataset.tone)).toEqual(['done', 'done', 'failed'])
      fireEvent.pointerEnter(done)
      act(() => {
        vi.advanceTimersByTime(7000)
      })
      expect(toasts().map((one) => one.dataset.tone)).toEqual(['done', 'failed'])
      fireEvent.pointerLeave(done)
      act(() => {
        vi.advanceTimersByTime(7000)
      })
      expect(toasts().map((one) => one.dataset.tone)).toEqual(['failed'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the graph of links', () => {
  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  const button = () => screen.getByRole('button', { name: 'Sơ đồ liên kết' })

  it('counts every note, linked or not, as the vault changes', async () => {
    const { vault, person } = await show({ 'a.md': '[[b]]', 'b.md': '', 'c.md': '![[p.png]]' })
    await person.click(button())
    const graph = await screen.findByRole('img')
    expect(graph).toHaveAccessibleName('Sơ đồ liên kết: 3 ghi chú, 1 liên kết')
    expect(button()).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('checkbox')).toBeNull()
    act(() => {
      vault.changeOutside('c.md', '[[a]]')
    })
    await waitFor(() => {
      expect(graph).toHaveAccessibleName('Sơ đồ liên kết: 3 ghi chú, 2 liên kết')
    })
    await person.click(await row('a'))
    expect(await title()).toHaveValue('a')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('shows notes without links, and says so when there is none or it cannot be read', async () => {
    const { vault, person } = await show({ 'a.md': '' })
    await person.click(button())
    expect(await screen.findByRole('img')).toHaveAccessibleName(/1 ghi chú, 0 liên kết/)
    act(() => {
      vault.changeOutside('a.md', null)
    })
    expect(await screen.findByText(/^Chưa có ghi chú/)).toBeInTheDocument()
    vi.spyOn(vault.bridge, 'graph').mockRejectedValue(new Error('no'))
    act(() => {
      vault.changeOutside('b.md', '[[a]]')
    })
    expect(await screen.findByText(/Không hiện được sơ đồ/)).toBeInTheDocument()
  })
})

describe('the tabs', () => {
  const tab = (name: string) => screen.findByRole('tab', { name })
  const tabs = () => screen.queryAllByRole('tab').map((one) => one.textContent)
  const viewOf = (editor: HTMLElement) => {
    const view = EditorView.findFromDOM(editor)
    if (!view) throw new Error('no editor')
    return view
  }
  const editor = () => screen.findByRole('textbox', { name: 'Nội dung ghi chú' })

  it('show, close and walk by mouse and keyboard', async () => {
    const { person } = await show({ 'a.md': '', 'b.md': '', 'c.md': '' })
    expect(screen.queryByRole('tablist')).toBeNull()
    for (const name of ['a', 'b', 'c']) await person.click(await row(name))
    await waitFor(() => {
      expect(tabs()).toEqual(['a', 'b', 'c'])
    })
    await person.click(await tab('a'))
    expect(await title()).toHaveValue('a')
    expect(await tab('a')).toHaveAttribute('aria-selected', 'true')
    await person.keyboard('{Control>}{Tab}{/Control}')
    await waitFor(async () => {
      expect(await title()).toHaveValue('b')
    })
    await person.keyboard('{Control>}{Shift>}{Tab}{/Shift}{/Control}')
    await waitFor(async () => {
      expect(await title()).toHaveValue('a')
    })
    await person.keyboard('{Control>}w{/Control}')
    await waitFor(() => {
      expect(tabs()).toEqual(['b', 'c'])
    })
    await person.pointer({ keys: '[MouseMiddle]', target: await tab('c') })
    await waitFor(() => {
      expect(tabs()).toEqual(['b'])
    })
    await person.click(screen.getByRole('button', { name: 'Đóng tab “b”' }))
    await waitFor(() => {
      expect(screen.queryByRole('tablist')).toBeNull()
    })
    expect(screen.getByText('Chọn một ghi chú, hoặc viết ghi chú mới.')).toBeInTheDocument()
  })

  it('are walked with the arrows without being opened, and closed with Delete', async () => {
    const { person } = await show({ 'a.md': '', 'b.md': '' })
    await person.click(await row('a'))
    await person.click(await row('b'))
    const last = await tab('b')
    act(() => {
      last.focus()
    })
    await person.keyboard('{ArrowRight}')
    expect(await tab('a')).toHaveFocus()
    expect(await title()).toHaveValue('b')
    await person.keyboard('{Delete}')
    await waitFor(() => {
      expect(tabs()).toEqual(['b'])
    })
    expect(await title()).toHaveValue('b')
  })

  it('keep the keyboard when one of them is closed with Delete', async () => {
    const { person } = await show({ 'a.md': '', 'b.md': '', 'c.md': '' })
    for (const name of ['a', 'b', 'c']) await person.click(await row(name))
    const last = await tab('c')
    act(() => {
      last.focus()
    })
    await person.keyboard('{ArrowLeft}{Delete}')
    await waitFor(() => {
      expect(tabs()).toEqual(['a', 'c'])
    })
    expect(await tab('c')).toHaveFocus()
  })

  it('keep a title being typed when closed by the middle button', async () => {
    const { vault, person } = await show({ 'a.md': '', 'b.md': '' })
    await person.click(await row('a'))
    await person.clear(await title())
    await person.type(await title(), 'mới')
    await person.pointer({ keys: '[MouseMiddle]', target: await tab('a') })
    await waitFor(() => {
      expect(tabs()).toEqual([])
    })
    expect([...vault.files.keys()].sort()).toEqual(['b.md', 'mới.md'])
  })

  it('stay to say why a title is refused, and close when asked again', async () => {
    const { vault, person } = await show({ 'a.md': '', 'b.md': '' })
    await person.click(await row('a'))
    await person.clear(await title())
    await person.type(await title(), 'b')
    await person.keyboard('{Control>}w{/Control}')
    expect(await screen.findByRole('alert')).toHaveTextContent('đã có tệp cùng tên')
    expect(await title()).toHaveValue('b')
    await waitFor(async () => {
      expect(await editor()).toHaveFocus()
    })
    await person.keyboard('{Control>}w{/Control}')
    await waitFor(() => {
      expect(tabs()).toEqual([])
    })
    expect([...vault.files.keys()]).toEqual(['a.md', 'b.md'])
  })

  it('leave the cursor in the text when there is nowhere to go or the words cannot be saved', async () => {
    const { vault, workspace, person } = await show({ 'a.md': '', 'b.md': '' })
    await person.click(await row('a'))
    await waitFor(async () => {
      expect(await editor()).toHaveFocus()
    })
    await person.keyboard('{Control>}{Tab}{/Control}')
    expect(await editor()).toHaveFocus()
    await person.click(await row('b'))
    await waitFor(() => {
      expect(tabs()).toEqual(['a', 'b'])
    })
    vault.isFull = true
    act(() => {
      workspace.store.getState().focused.edit('mine')
    })
    for (const keys of ['{Control>}w{/Control}', '{Control>}{Tab}{/Control}']) {
      await person.keyboard(keys)
      await act(() => workspace.settle())
      await waitFor(async () => {
        expect(await editor()).toHaveFocus()
      })
    }
    expect(tabs()).toEqual(['a', 'b'])
  })

  it('ask nothing for a graph that is not shown', async () => {
    HTMLCanvasElement.prototype.getContext = () => null
    const { vault, workspace, person } = await show({ 'a.md': '[[b]]', 'b.md': '' })
    await person.click(screen.getByRole('button', { name: 'Sơ đồ liên kết' }))
    await screen.findByRole('img')
    await person.click(await row('a'))
    await title()
    const graph = vi.spyOn(vault.bridge, 'graph')
    act(() => {
      vault.changeOutside('b.md', '[[a]] x')
    })
    await act(() => workspace.settle())
    expect(graph).not.toHaveBeenCalled()
    await person.click(await tab('Sơ đồ liên kết'))
    await waitFor(() => {
      expect(graph).toHaveBeenCalledTimes(1)
    })
  })

  it('have a plus that writes a note where the open file is', async () => {
    const { vault, workspace, person } = await show({ 'f/a.md': '', 'g/x.md': '' })
    const plus = () => screen.getByRole('button', { name: 'Tạo ghi chú cạnh tệp đang mở' })
    await act(() => workspace.open('f/a.md'))
    await person.click(plus())
    await waitFor(() => {
      expect(vault.files.has('f/Chưa đặt tên.md')).toBe(true)
    })
    expect(tabs()).toEqual(['a', 'Chưa đặt tên'])
    vault.pictures.add('g/p.png')
    await act(() => workspace.noticed(['']))
    await act(() => workspace.openPicture('g/p.png'))
    await person.click(plus())
    await waitFor(() => {
      expect(vault.files.has('g/Chưa đặt tên.md')).toBe(true)
    })
  })

  it('tell apart two notes of one name by their folder', async () => {
    const { workspace } = await show({ 'f/a.md': '', 'g/a.md': '', 'g/b.md': '' })
    for (const path of ['f/a.md', 'g/a.md', 'g/b.md']) await act(() => workspace.open(path))
    expect(tabs()).toEqual(['af', 'ag', 'b'])
  })

  it('give back the cursor and the undo of a note, on the text its file now has', async () => {
    const { vault, workspace } = await show({ 'a.md': 'một hai', 'b.md': '' })
    await act(() => workspace.open('a.md'))
    const first = viewOf(await editor())
    act(() => {
      first.dispatch({
        changes: { from: 7, insert: ' ba' },
        selection: { anchor: 10 },
        userEvent: 'input.type',
      })
    })
    await act(() => workspace.open('b.md'))
    expect(vault.files.get('a.md')).toBe('một hai ba')
    vault.files.set('a.md', 'KHÔNG một hai ba')
    await act(() => workspace.open('a.md'))
    const second = viewOf(await editor())
    expect(second).not.toBe(first)
    expect(second.state.doc.toString()).toBe('KHÔNG một hai ba')
    expect(second.state.selection.main.head).toBe(16)
    act(() => {
      undo(second)
    })
    expect(second.state.doc.toString()).toBe('KHÔNG một hai')
    await act(() => workspace.save())
    expect(vault.files.get('a.md')).toBe('KHÔNG một hai')
  })

  it('forget a note once closed, and never write on opening one', async () => {
    const { vault, workspace } = await show({ 'a.md': 'một', 'b.md': '' })
    const write = vi.spyOn(vault.bridge, 'write')
    await act(() => workspace.open('a.md'))
    act(() => {
      viewOf(document.querySelector<HTMLElement>('.cm-content') ?? document.body).dispatch({
        selection: { anchor: 3 },
      })
    })
    await act(() => workspace.open('b.md'))
    await act(() => workspace.open('a.md'))
    expect(viewOf(await editor()).state.selection.main.head).toBe(3)
    const [tabOfA] = workspace.store.getState().focused.now.tabs
    await act(() => workspace.closeTab(tabOfA?.id ?? 0))
    await act(() => workspace.open('a.md'))
    expect(viewOf(await editor()).state.selection.main.head).toBe(0)
    expect(write).not.toHaveBeenCalled()
  })
})
