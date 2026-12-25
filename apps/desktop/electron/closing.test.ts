import { expect, it, vi } from 'vitest'

import { closeOnceSaved } from './closing.ts'

function windowThat(closing: { canAnswer?: boolean; askToSave?: () => Promise<boolean> }) {
  const happened: string[] = []
  let close = () => false
  const note = (what: string) => () => {
    happened.push(what)
  }
  closeOnceSaved(
    {
      on: (_event, listener) => {
        close = () => {
          let isKept = false
          listener({
            preventDefault: () => {
              isKept = true
            },
          })
          return isKept
        }
      },
      destroy: note('destroyed'),
    },
    {
      canAnswer: () => closing.canAnswer ?? true,
      askToSave: closing.askToSave ?? (() => Promise.resolve(true)),
      settled: () => Promise.resolve(happened.push('settled')),
      closed: note('closed'),
      stayed: note('stayed'),
    },
  )
  return { happened, close: () => close() }
}

it('closes only once the words are saved and the vault is at rest', async () => {
  const { happened, close } = windowThat({})
  expect(close()).toBe(true)
  expect(happened).toEqual([])
  await vi.waitFor(() => {
    expect(happened).toEqual(['settled', 'destroyed', 'closed'])
  })
})

it.each([
  ['refused', () => Promise.resolve(false)],
  ['failed', () => Promise.reject(new Error('no'))],
])('stays open when saving %s', async (_, askToSave) => {
  const { happened, close } = windowThat({ askToSave })
  expect(close()).toBe(true)
  await vi.waitFor(() => {
    expect(happened).toEqual(['stayed'])
  })
})

it('asks once, however often it is told to close', () => {
  const askToSave = vi.fn(() => new Promise<boolean>(() => undefined))
  const { close } = windowThat({ askToSave })
  expect([close(), close()]).toEqual([true, true])
  expect(askToSave).toHaveBeenCalledTimes(1)
})

it('does not hold back a window that cannot answer', () => {
  const { close, happened } = windowThat({ canAnswer: false })
  expect(close()).toBe(false)
  expect(happened).toEqual([])
})
