import type { Graph } from '../../shared/bridge'
import { pointsFrom } from './quadtree'

const REPULSION = 220
const LINK_LENGTH = 70
const PULL = 0.05
const PULL_ALONE = 0.065
const DRAG = 0.6
const GLIDE = 0.92
const AT_REST = 0.05
const COOLING = 1 - 0.001 ** (1 / 300)
const COLD = 0.001
const WARM = 0.3
const LET_GO = 0.1
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const FIRST_SPACING = 14

const isSameGraph = (one: Graph, other: Graph) => JSON.stringify(one) === JSON.stringify(other)

export class Layout {
  readonly graph: Graph
  readonly x: Float64Array
  readonly y: Float64Array
  readonly degrees: Uint32Array
  readonly neighbours: readonly ReadonlySet<number>[]
  readonly #vx: Float64Array
  readonly #vy: Float64Array
  #heat = 1
  #held: number | null = null
  #thrown: { readonly at: number; readonly vx: number; readonly vy: number } | null = null
  #isByHand = false

  constructor(graph: Graph, before: Layout | null = null) {
    const count = graph.notes.length
    const neighbours = graph.notes.map(() => new Set<number>())
    for (const [from, to] of graph.links) {
      neighbours[from]?.add(to)
      neighbours[to]?.add(from)
    }
    this.graph = graph
    this.neighbours = neighbours
    this.degrees = Uint32Array.from(neighbours, ({ size }) => size)
    this.x = new Float64Array(count)
    this.y = new Float64Array(count)
    this.#vx = new Float64Array(count)
    this.#vy = new Float64Array(count)
    this.#place(before)
    if (!before) return
    this.#heat = isSameGraph(before.graph, graph) ? before.#heat : WARM
    this.#isByHand = before.#isByHand
    const held =
      before.#held === null ? -1 : graph.notes.indexOf(before.graph.notes[before.#held] ?? '')
    this.#held = held === -1 ? null : held
  }

  get isSettled(): boolean {
    return this.#held === null && (this.#heat < COLD || this.x.length === 0)
  }

  get held(): number | null {
    return this.#held
  }

  get isByHand(): boolean {
    return this.#isByHand && !this.isSettled
  }

  hold(at: number, x: number, y: number): void {
    this.#held = at
    this.#thrown = null
    this.#isByHand = true
    this.x[at] = x
    this.y[at] = y
  }

  letGo(vx: number, vy: number): void {
    const at = this.#held
    if (at === null) return
    this.#held = null
    this.#thrown = { at, vx, vy }
    if (this.#heat <= WARM) this.#heat = LET_GO
  }

  tick(): void {
    this.#heat -= this.#heat * COOLING
    if (this.#held !== null) this.#heat = Math.max(this.#heat, WARM)
    this.#pullLinks()
    this.#pushApart()
    const { x, y } = this
    for (let at = 0; at < x.length; at += 1) {
      if (at === this.#held) {
        this.#vx[at] = 0
        this.#vy[at] = 0
        continue
      }
      const pull = (this.degrees[at] === 0 ? PULL_ALONE : PULL) * this.#heat
      const vx = ((this.#vx[at] ?? 0) - (x[at] ?? 0) * pull) * DRAG
      const vy = ((this.#vy[at] ?? 0) - (y[at] ?? 0) * pull) * DRAG
      this.#vx[at] = vx
      this.#vy[at] = vy
      x[at] = (x[at] ?? 0) + vx
      y[at] = (y[at] ?? 0) + vy
    }
    this.#glide()
  }

  #glide(): void {
    if (!this.#thrown) return
    const { at, vx, vy } = this.#thrown
    this.x[at] = (this.x[at] ?? 0) + vx
    this.y[at] = (this.y[at] ?? 0) + vy
    this.#thrown = Math.hypot(vx, vy) < AT_REST ? null : { at, vx: vx * GLIDE, vy: vy * GLIDE }
  }

  #place(before: Layout | null): void {
    const known = new Map(before?.graph.notes.map((path, at) => [path, at]))
    const isPlaced = new Uint8Array(this.x.length)
    const put = (at: number, x: number, y: number) => {
      this.x[at] = x
      this.y[at] = y
      isPlaced[at] = 1
    }
    this.graph.notes.forEach((path, at) => {
      const was = known.get(path)
      if (was !== undefined) put(at, before?.x[was] ?? 0, before?.y[was] ?? 0)
    })
    this.#byNearness().forEach((at, order) => {
      if (isPlaced[at]) return
      const beside = [...(this.neighbours[at] ?? [])].find((other) => before && isPlaced[other])
      const angle = order * GOLDEN_ANGLE
      const far = beside === undefined ? FIRST_SPACING * Math.sqrt(order + 0.5) : FIRST_SPACING
      const fromX = beside === undefined ? 0 : (this.x[beside] ?? 0)
      const fromY = beside === undefined ? 0 : (this.y[beside] ?? 0)
      put(at, fromX + far * Math.cos(angle), fromY + far * Math.sin(angle))
    })
  }

  #byNearness(): number[] {
    const reached = new Set<number>()
    const starts = [...this.degrees.keys()].sort(
      (a, b) => (this.degrees[b] ?? 0) - (this.degrees[a] ?? 0),
    )
    for (const start of starts) {
      if (reached.has(start)) continue
      const waiting = [start]
      reached.add(start)
      for (const at of waiting)
        for (const other of this.neighbours[at] ?? []) {
          if (reached.has(other)) continue
          reached.add(other)
          waiting.push(other)
        }
    }
    return [...reached]
  }

  #pullLinks(): void {
    const { x, y, degrees } = this
    for (const [from, to] of this.graph.links) {
      const dx = (x[to] ?? 0) + (this.#vx[to] ?? 0) - (x[from] ?? 0) - (this.#vx[from] ?? 0)
      const dy = (y[to] ?? 0) + (this.#vy[to] ?? 0) - (y[from] ?? 0) - (this.#vy[from] ?? 0)
      const length = Math.hypot(dx, dy) || 1
      const ofFrom = degrees[from] ?? 1
      const ofTo = degrees[to] ?? 1
      const pull = (((length - LINK_LENGTH) / length) * this.#heat) / Math.min(ofFrom, ofTo)
      const share = ofFrom / (ofFrom + ofTo)
      this.#push(to, -dx * pull * share, -dy * pull * share)
      this.#push(from, dx * pull * (1 - share), dy * pull * (1 - share))
    }
  }

  #pushApart(): void {
    const { x, y } = this
    const eachFrom = pointsFrom(x, y)
    for (let at = 0; at < x.length; at += 1) {
      eachFrom(at, (px, py, mass) => {
        const dx = (x[at] ?? 0) - px || 0.01 * Math.cos(at)
        const dy = (y[at] ?? 0) - py || 0.01 * Math.sin(at)
        const far = Math.max(dx * dx + dy * dy, 1)
        const push = (REPULSION * mass * this.#heat) / far
        this.#push(at, dx * push, dy * push)
      })
    }
  }

  #push(at: number, dx: number, dy: number): void {
    this.#vx[at] = (this.#vx[at] ?? 0) + dx
    this.#vy[at] = (this.#vy[at] ?? 0) + dy
  }
}
