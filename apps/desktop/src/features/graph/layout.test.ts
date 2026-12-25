import { describe, expect, it } from 'vitest'

import type { Graph } from '../../shared/bridge'
import { Layout } from './layout'
import { speedOf } from './speed'
import { fitted, noteAt, zoomed } from './view'

const settled = (graph: Graph, before: Layout | null = null) => {
  const layout = new Layout(graph, before)
  for (let tick = 0; tick < 1000 && !layout.isSettled; tick += 1) layout.tick()
  return layout
}
const between = ({ x, y }: Layout, one: number, other: number) =>
  Math.hypot((x[one] ?? NaN) - (x[other] ?? NaN), (y[one] ?? NaN) - (y[other] ?? NaN))
const TWO_GROUPS: Graph = {
  notes: ['a.md', 'b.md', 'c.md', 'x.md', 'y.md', 'z.md'],
  links: [
    [0, 1],
    [1, 2],
    [0, 2],
    [3, 4],
    [4, 5],
    [3, 5],
  ],
}

describe('the layout', () => {
  it('settles with linked notes nearer than the others, and none on another', () => {
    const layout = settled(TWO_GROUPS)
    expect(layout.isSettled).toBe(true)
    const linked = TWO_GROUPS.links.map(([from, to]) => between(layout, from, to))
    const apart = [0, 1, 2].flatMap((one) => [3, 4, 5].map((other) => between(layout, one, other)))
    expect(Math.min(...linked)).toBeGreaterThan(30)
    expect(Math.max(...linked)).toBeLessThan(Math.min(...apart))
  })

  it('keeps the notes without links outside the others, but not far from them', () => {
    const linked = Array.from({ length: 60 }, (_, at) => `${at}.md`)
    const layout = settled({
      notes: [...linked, ...Array.from({ length: 5 }, (_, at) => `alone ${at}.md`)],
      links: linked.slice(1).map((_, at) => [Math.floor(at / 4), at + 1] as const),
    })
    const far = (at: number) => Math.hypot(layout.x[at] ?? NaN, layout.y[at] ?? NaN)
    const edge = Math.max(...linked.map((_, at) => far(at)))
    for (const at of [60, 61, 62, 63, 64]) {
      expect(far(at)).toBeGreaterThan(edge)
      expect(far(at)).toBeLessThan(edge * 1.2)
    }
  })

  it('leaves every note in its place when nothing changed, and near it when a note comes', () => {
    const before = settled(TWO_GROUPS)
    const same = new Layout(structuredClone(TWO_GROUPS), before)
    expect(same.isSettled).toBe(true)
    expect([...same.x]).toEqual([...before.x])
    const grown = new Layout(
      {
        notes: ['0.md', ...TWO_GROUPS.notes],
        links: [[0, 1], ...TWO_GROUPS.links.map(([a, b]) => [a + 1, b + 1] as const)],
      },
      before,
    )
    expect(grown.isSettled).toBe(false)
    expect([...grown.x].slice(1)).toEqual([...before.x])
    expect(between(grown, 0, 1)).toBeLessThan(20)
  })

  it('stands an empty graph, one note, and notes on the same spot', () => {
    expect(settled({ notes: [], links: [] }).isSettled).toBe(true)
    expect(Number.isFinite(settled({ notes: ['a.md'], links: [] }).x[0])).toBe(true)
    const before = settled({ notes: ['a.md', 'b.md'], links: [] })
    before.x.fill(0)
    before.y.fill(0)
    const graph: Graph = { notes: ['a.md', 'b.md'], links: [[0, 1]] }
    expect(between(settled(graph, before), 0, 1)).toBeGreaterThan(30)
  })

  it('takes hardly longer for each note when there are ten times as many', () => {
    const timeOf = (count: number) => {
      const notes = Array.from({ length: count }, (_, at) => `${at}.md`)
      const links = notes.slice(1).map((_, at) => [Math.floor(at / 3), at + 1] as const)
      const layout = new Layout({ notes, links })
      const times = Array.from({ length: 8 }, () => {
        const start = performance.now()
        layout.tick()
        return performance.now() - start
      })
      return Math.min(...times)
    }
    timeOf(1000)
    expect(timeOf(10_000) / timeOf(1000)).toBeLessThan(45)
  })
})

describe('a note taken by hand', () => {
  const ticks = (layout: Layout, count: number) => {
    for (let tick = 0; tick < count; tick += 1) layout.tick()
  }
  const taken = (at: number, dx: number) => {
    const layout = settled(TWO_GROUPS)
    layout.hold(at, (layout.x[at] ?? 0) + dx, layout.y[at] ?? 0)
    return layout
  }

  it('is where the hand is, and draws the notes it is linked to', () => {
    const before = settled(TWO_GROUPS)
    const layout = taken(0, 400)
    ticks(layout, 600)
    expect(layout.isSettled).toBe(false)
    expect(layout.x[0]).toBe((before.x[0] ?? 0) + 400)
    expect(layout.y[0]).toBe(before.y[0])
    expect(between(layout, 0, 1)).toBeLessThan(200)
    expect(layout.x[1]).toBeGreaterThan((before.x[1] ?? 0) + 100)
  })

  it('stays about where it is let go at rest, and the graph settles', () => {
    const layout = settled({ notes: ['a.md', 'b.md'], links: [] })
    layout.hold(0, 200, 0)
    ticks(layout, 5)
    layout.letGo(0, 0)
    for (let tick = 0; tick < 1000 && !layout.isSettled; tick += 1) layout.tick()
    expect(layout.isSettled).toBe(true)
    expect(layout.x[0]).toBeGreaterThan(120)
    expect(layout.x[0]).toBeLessThan(230)
  })

  it('glides on when it is thrown, further when it is thrown harder', () => {
    const glide = (speed: number) => {
      const layout = taken(0, 0)
      const from = layout.x[0] ?? 0
      layout.letGo(speed, 0)
      ticks(layout, 12)
      return (layout.x[0] ?? 0) - from
    }
    expect(glide(5)).toBeGreaterThan(glide(0) + 15)
    expect(glide(20)).toBeGreaterThan(glide(5) + 60)
  })

  it('stays in the hand when the graph changes, and leaves it when it is gone', () => {
    const layout = taken(1, 300)
    const x = layout.x[1]
    const grown = new Layout({ notes: ['0.md', ...TWO_GROUPS.notes], links: [] }, layout)
    ticks(grown, 20)
    expect(grown.held).toBe(2)
    expect(grown.x[2]).toBe(x)
    expect(new Layout({ notes: ['a.md'], links: [] }, layout).held).toBeNull()
  })
})

describe('the speed of a hand', () => {
  it('is that of its last moment, by tick of the clock', () => {
    const path = [
      { x: 0, y: 0, time: 0 },
      { x: 500, y: 0, time: 900 },
      { x: 530, y: 15, time: 950 },
    ]
    const speed = speedOf(path, 950)
    expect(speed.x).toBeCloseTo(10)
    expect(speed.y).toBeCloseTo(5)
  })

  it('is none once the hand has rested, or never moved', () => {
    const path = [
      { x: 0, y: 0, time: 0 },
      { x: 90, y: 0, time: 40 },
    ]
    expect(speedOf(path, 300)).toEqual({ x: 0, y: 0 })
    expect(speedOf([], 0)).toEqual({ x: 0, y: 0 })
    expect(speedOf([{ x: 1, y: 1, time: 5 }], 5)).toEqual({ x: 0, y: 0 })
  })

  it('never throws a note out of sight', () => {
    const path = [
      { x: 0, y: 0, time: 0 },
      { x: 3000, y: 4000, time: 10 },
    ]
    const { x, y } = speedOf(path, 10)
    expect(Math.hypot(x, y)).toBeCloseTo(30)
    expect(y / x).toBeCloseTo(4 / 3)
  })
})

describe('the view', () => {
  const size = { width: 800, height: 600 }
  const layout = settled(TWO_GROUPS)

  it('holds every note, and finds the one under the mouse', () => {
    const view = fitted(layout, size)
    for (let at = 0; at < 6; at += 1) {
      const x = (layout.x[at] ?? 0) * view.scale + view.x
      const y = (layout.y[at] ?? 0) * view.scale + view.y
      expect(x).toBeGreaterThan(20)
      expect(x).toBeLessThan(780)
      expect(y).toBeGreaterThan(20)
      expect(y).toBeLessThan(580)
      expect(noteAt(layout, view, x + 5, y)).toBe(at)
    }
    expect(noteAt(layout, view, 1, 1)).toBeNull()
  })

  it('zooms around the mouse, within limits', () => {
    const view = { scale: 1, x: 100, y: 50 }
    const near = zoomed(view, 2, 300, 200)
    expect(near).toEqual({ scale: 2, x: -100, y: -100 })
    expect(zoomed(near, 0.5, 300, 200)).toEqual(view)
    expect(zoomed(view, 1e9, 0, 0).scale).toBe(4)
    expect(zoomed(view, 1e-9, 0, 0).scale).toBe(0.02)
  })
})
