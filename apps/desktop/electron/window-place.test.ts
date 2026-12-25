import { describe, expect, it } from 'vitest'

import { boundsOnScreens, inside, placeKept } from './window-place.ts'

const MAIN = { x: 0, y: 0, width: 1920, height: 1040 }
const SECOND = { x: -1600, y: 100, width: 1600, height: 860 }

describe('where the window opens', () => {
  it('is where it was, on the second screen too', () => {
    const bounds = { x: -1500, y: 150, width: 1000, height: 700 }
    expect(boundsOnScreens(bounds, [MAIN, SECOND], MAIN)).toEqual(bounds)
  })

  it('is unchanged when it was snapped to an edge, its hidden borders past the screen', () => {
    const snapped = { x: -7, y: 0, width: 974, height: 1047 }
    expect(boundsOnScreens(snapped, [MAIN], MAIN)).toEqual(snapped)
    expect(boundsOnScreens({ ...snapped, x: -20 }, [MAIN], MAIN)).toMatchObject({ x: 0 })
  })

  it('is the middle of the main screen when the second one is gone', () => {
    const bounds = { x: -1500, y: 150, width: 1000, height: 700 }
    expect(boundsOnScreens(bounds, [MAIN], MAIN)).toEqual({
      x: 460,
      y: 170,
      width: 1000,
      height: 700,
    })
  })

  it('is whole on the screen that held most of it, and no larger', () => {
    expect(
      boundsOnScreens({ x: -300, y: -50, width: 1000, height: 700 }, [SECOND, MAIN], MAIN),
    ).toEqual({ x: 0, y: 0, width: 1000, height: 700 })
    expect(inside({ x: 0, y: 0, width: 3000, height: 2000 }, SECOND)).toEqual({
      x: -1600,
      y: 100,
      width: 1600,
      height: 860,
    })
  })
})

it('takes only a whole place for one', () => {
  const bounds = { x: 1, y: 2, width: 3, height: 4 }
  expect(placeKept({ bounds, isMaximized: true })).toEqual({
    bounds,
    isMaximized: true,
    isFullScreen: false,
  })
  for (const damaged of [
    null,
    4,
    {},
    { bounds: null },
    { bounds: { ...bounds, x: '1' } },
    { bounds: { ...bounds, y: 1.5 } },
    { bounds: { ...bounds, width: 0 } },
  ])
    expect(placeKept(damaged)).toBeNull()
})
