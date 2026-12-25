import { EditorView } from '@codemirror/view'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { LABELS } from './fake-surroundings'
import { NoteEditor } from './NoteEditor'

const open = vi.fn()

beforeEach(() => {
  vi.stubGlobal('open', open)
})

afterEach(() => {
  vi.unstubAllGlobals()
  open.mockReset()
  onEdit.mockReset()
})

const onEdit = vi.fn()

const editor = (text: string, showsSource = false) => (
  <NoteEditor
    text={text}
    showsSource={showsSource}
    revision={0}
    remembered={undefined}
    onLeave={vi.fn()}
    language="vi"
    listing={null}
    pictureAt={() => null}
    startsFocused={false}
    label="Text"
    hint=""
    blocks={[]}
    labels={LABELS}
    onCopy={vi.fn()}
    phrases={{}}
    notes={() => []}
    linkTextFor={(path) => path}
    exists={() => true}
    pictureUrl={() => Promise.resolve(null)}
    onEdit={onEdit}
    onFollow={vi.fn()}
    onPicture={() => Promise.resolve(null)}
    onDropped={vi.fn()}
  />
)

function clickLinkTo(address: string): void {
  render(editor(`before\n\n[word](${address})`))
  const link = screen.getByText('word')
  expect(link).toHaveAttribute('data-href', address)
  fireEvent.mouseDown(link, { button: 0 })
}

it.each(['https://a.vn/x', 'http://a.vn', 'mailto:a@b.vn'])('opens %s when clicked', (address) => {
  clickLinkTo(address)
  expect(open.mock.calls).toEqual([[address]])
})

it.each([
  'javascript:alert(1)',
  'JavaScript:alert(1)',
  'data:text/html,x',
  'file:///C:/Windows/x.exe',
  'ms-settings:',
  'app://window/index.html',
  'a.vn/x',
])('asks nothing of the browser for %s', (address) => {
  clickLinkTo(address)
  expect(open).not.toHaveBeenCalled()
})

it('shows a note as it is written and back, and changes none of it', () => {
  const written = '# Quý\n\n**đậm** [[Kế hoạch]]\n\n| a |\n| --- |\n| 1 |'
  const lines = () =>
    [...document.querySelectorAll('.cm-line')].map(({ textContent }) => textContent).join('\n')
  const { rerender } = render(editor(written))
  expect(screen.getByRole('table')).toBeVisible()
  expect(lines()).not.toContain('**')
  rerender(editor(written, true))
  expect(screen.queryByRole('table')).toBeNull()
  expect(lines()).toBe(written)
  rerender(editor(written))
  expect(screen.getByRole('table')).toBeVisible()
  expect(lines()).not.toContain('**')
  expect(onEdit).not.toHaveBeenCalled()
})

describe('the bar of the words chosen', () => {
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  })

  const choosing = async (text: string, anchor: number, head: number) => {
    render(
      <>
        <input aria-label="elsewhere" />
        {editor(text)}
      </>,
    )
    const view = EditorView.findFromDOM(screen.getByRole('textbox', { name: 'Text' }))
    if (!view) throw new Error('no editor')
    act(() => {
      view.focus()
      view.dispatch({ selection: { anchor, head } })
    })
    await waitFor(() => {
      expect(view.hasFocus).toBe(true)
    })
    return { view, written: () => view.state.doc.toString() }
  }
  const button = (name: string) => screen.findByRole('button', { name })

  it('puts a format on them and takes it off, the words still chosen', async () => {
    const { view, written } = await choosing('một hai', 4, 7)
    fireEvent.click(await button('Bold'))
    expect(written()).toBe('một **hai**')
    expect(onEdit).toHaveBeenLastCalledWith('một **hai**')
    await waitFor(async () => {
      expect(await button('Bold')).toHaveAttribute('aria-pressed', 'true')
    })
    const { from, to } = view.state.selection.main
    expect(view.state.sliceDoc(from, to)).toBe('hai')
    fireEvent.click(await button('Bold'))
    expect(written()).toBe('một hai')
  })

  it('is there only while words are chosen, by a hand that let go, in the editor', async () => {
    const { view } = await choosing('một hai', 4, 7)
    await button('Bold')
    const isGone = () =>
      waitFor(() => {
        expect(screen.queryByRole('toolbar')).toBeNull()
      })
    fireEvent.mouseDown(view.contentDOM, { button: 0 })
    act(() => {
      view.dispatch({ selection: { anchor: 0, head: 3 } })
    })
    await isGone()
    fireEvent.mouseUp(window)
    act(() => {
      view.dispatch({ selection: { anchor: 0, head: 3 } })
    })
    await button('Bold')
    fireEvent.keyDown(view.contentDOM, { key: 'Escape' })
    await isGone()
    act(() => {
      view.dispatch({ selection: { anchor: 0, head: 2 } })
    })
    await button('Bold')
    act(() => {
      screen.getByRole('textbox', { name: 'elsewhere' }).focus()
    })
    await isGone()
    act(() => {
      view.focus()
      view.dispatch({ selection: { anchor: 2 } })
    })
    await isGone()
  })

  it('writes a link to an address a browser opens, and says so of another', async () => {
    const { view, written } = await choosing('một hai', 4, 7)
    fireEvent.click(await button('Link'))
    const field = await screen.findByRole('textbox', { name: 'Address' })
    expect(field).toHaveFocus()
    fireEvent.change(field, { target: { value: 'javascript:alert(1)' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Not an address')
    expect(written()).toBe('một hai')
    fireEvent.change(field, { target: { value: 'a.vn' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(written()).toBe('một [hai](https://a.vn)')
    expect(view.hasFocus).toBe(true)
  })

  it('leaves an address as it is when it is confirmed untouched', async () => {
    const { written } = await choosing('[hai](b.md) ba', 1, 4)
    fireEvent.click(await button('Link'))
    fireEvent.keyDown(await screen.findByRole('textbox', { name: 'Address' }), { key: 'Enter' })
    await button('Link')
    expect(written()).toBe('[hai](b.md) ba')
  })

  it('changes nothing when the address is left, and takes a link off', async () => {
    const { written } = await choosing('[hai](https://a.vn) ba', 1, 4)
    fireEvent.click(await button('Link'))
    const field = await screen.findByRole('textbox', { name: 'Address' })
    expect(field).toHaveValue('https://a.vn')
    fireEvent.change(field, { target: { value: 'b.vn' } })
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(written()).toBe('[hai](https://a.vn) ba')
    fireEvent.click(await button('Link'))
    fireEvent.click(await button('Remove link'))
    expect(written()).toBe('hai ba')
  })
})
