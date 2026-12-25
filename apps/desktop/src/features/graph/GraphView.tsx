import { Maximize, Minus, Plus } from 'lucide-react'
import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { Graph } from '../../shared/bridge'
import { IconButton } from '../../shared/ui/IconButton'
import { type Colors, colorsOf, draw } from './draw'
import { Layout } from './layout'
import { recentSteps, speedOf, type Step, TICK } from './speed'
import { fitted, moved, noteAt, type Size, type View, zoomed } from './view'

const WORK_PER_FRAME = 10
const STEP = 1.3
const ARROW_STEP = 60
const STILL_A_CLICK = 4
const MOST_TICKS = 3

class Stage {
  readonly #canvas: HTMLCanvasElement
  #layout: Layout | null = null
  #byDegree: number[] = []
  #current: number | null = null
  #pointed: number | null = null
  #view: View = { scale: 1, x: 0, y: 0 }
  #size: Size = { width: 0, height: 0 }
  #colors: Colors
  #follows = true
  #frame: number | null = null
  #isPaused = false
  #ticked = 0

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas
    this.#colors = colorsOf(canvas)
  }

  show(graph: Graph, current: string | null): void {
    this.#isPaused = false
    const layout = new Layout(graph, this.#layout)
    this.#layout = layout
    this.#byDegree = [...layout.degrees.keys()].sort(
      (a, b) => (layout.degrees[b] ?? 0) - (layout.degrees[a] ?? 0),
    )
    const at = current === null ? -1 : graph.notes.indexOf(current)
    this.#current = at === -1 ? null : at
    this.#pointed = layout.held
    this.#soon()
  }

  measure(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas
    this.#size = { width, height }
    this.#soon()
  }

  recolor(): void {
    this.#colors = colorsOf(this.#canvas)
    this.#soon()
  }

  fit(): void {
    this.#follows = true
    this.#soon()
  }

  move(dx: number, dy: number): void {
    this.#follows = false
    this.#view = moved(this.#view, dx, dy)
    this.#soon()
  }

  zoom(by: number, x = this.#size.width / 2, y = this.#size.height / 2): void {
    this.#follows = false
    this.#view = zoomed(this.#view, by, x, y)
    this.#soon()
  }

  point(at: { x: number; y: number } | null): string | null {
    const layout = this.#layout
    const found = at && layout ? noteAt(layout, this.#view, at.x, at.y) : null
    if (found !== this.#pointed) {
      this.#pointed = found
      this.#soon()
    }
    return found === null ? null : (layout?.graph.notes[found] ?? null)
  }

  take(at: { x: number; y: number }): boolean {
    const layout = this.#layout
    const found = layout ? noteAt(layout, this.#view, at.x, at.y) : null
    if (!layout || found === null) return false
    this.#follows = false
    this.#pointed = found
    layout.hold(found, layout.x[found] ?? 0, layout.y[found] ?? 0)
    this.#soon()
    return true
  }

  drag(dx: number, dy: number): void {
    const layout = this.#layout
    const held = layout?.held ?? null
    if (!layout || held === null) return
    const { scale } = this.#view
    layout.hold(held, (layout.x[held] ?? 0) + dx / scale, (layout.y[held] ?? 0) + dy / scale)
    this.#soon()
  }

  letGo(speed: { x: number; y: number }): void {
    const { scale } = this.#view
    this.#layout?.letGo(speed.x / scale, speed.y / scale)
    this.#soon()
  }

  stop(): void {
    this.#layout?.letGo(0, 0)
    this.#isPaused = true
    if (this.#frame !== null) cancelAnimationFrame(this.#frame)
    this.#frame = null
  }

  #sharpen(): number {
    const density = window.devicePixelRatio
    const [width, height] = [this.#size.width, this.#size.height].map((one) =>
      Math.round(one * density),
    )
    if (width !== undefined && this.#canvas.width !== width) this.#canvas.width = width
    if (height !== undefined && this.#canvas.height !== height) this.#canvas.height = height
    return density
  }

  #soon(): void {
    if (this.#isPaused) return
    this.#frame ??= requestAnimationFrame(() => {
      this.#frame = null
      this.#step()
    })
  }

  #work(layout: Layout): void {
    const now = performance.now()
    if (!layout.isByHand) {
      while (!layout.isSettled && performance.now() < now + WORK_PER_FRAME) layout.tick()
      this.#ticked = now
      return
    }
    const due = Math.min(Math.floor((now - this.#ticked) / TICK), MOST_TICKS)
    if (due === 0) return
    for (let tick = 0; tick < due && performance.now() < now + WORK_PER_FRAME; tick += 1)
      layout.tick()
    this.#ticked = Math.max(this.#ticked + due * TICK, now - TICK)
  }

  #step(): void {
    const layout = this.#layout
    const context = this.#canvas.getContext('2d')
    if (!layout || !context) return
    this.#work(layout)
    if (this.#follows) this.#view = fitted(layout, this.#size)
    const density = this.#sharpen()
    context.setTransform(density, 0, 0, density, 0, 0)
    draw(context, {
      layout,
      byDegree: this.#byDegree,
      view: this.#view,
      size: this.#size,
      colors: this.#colors,
      pointed: this.#pointed,
      current: this.#current,
    })
    if (!layout.isSettled) this.#soon()
  }
}

interface Held {
  readonly x: number
  readonly y: number
  readonly isNote: boolean
  readonly isMoving: boolean
  readonly path: readonly Step[]
}

interface GraphViewProps {
  readonly isShown: boolean
  readonly graph: Graph
  readonly current: string | null
  readonly onOpen: (path: string) => void
}

export function GraphView({ isShown, graph, current, onOpen }: GraphViewProps) {
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage>(null)
  const held = useRef<Held | null>(null)

  useEffect(() => {
    const place = canvas.current
    if (!place) return
    const made = new Stage(place)
    stage.current = made
    const resized = new ResizeObserver(() => {
      made.measure()
    })
    resized.observe(place)
    const onResize = () => {
      made.measure()
    }
    window.addEventListener('resize', onResize)
    const themed = new MutationObserver(() => {
      made.recolor()
    })
    themed.observe(document.documentElement, { attributeFilter: ['class', 'style'] })
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      made.zoom(Math.exp(-event.deltaY * 0.0015), event.offsetX, event.offsetY)
    }
    place.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      made.stop()
      resized.disconnect()
      window.removeEventListener('resize', onResize)
      themed.disconnect()
      place.removeEventListener('wheel', onWheel)
      stage.current = null
    }
  }, [])

  useEffect(() => {
    if (isShown) stage.current?.show(graph, current)
    else stage.current?.stop()
  }, [isShown, graph, current])

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const { offsetX: x, offsetY: y } = event.nativeEvent
    const note = stage.current?.point({ x, y }) ?? null
    event.currentTarget.style.cursor = note === null ? 'grab' : 'pointer'
    return note
  }
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = held.current
    if (!from) {
      point(event)
      return
    }
    const { clientX: x, clientY: y, timeStamp: time } = event
    const [dx, dy] = [x - from.x, y - from.y]
    if (!from.isMoving && Math.hypot(dx, dy) < STILL_A_CLICK) return
    const { offsetX, offsetY } = event.nativeEvent
    const isNote = from.isMoving
      ? from.isNote
      : (stage.current?.take({ x: offsetX - dx, y: offsetY - dy }) ?? false)
    held.current = {
      x,
      y,
      isNote,
      isMoving: true,
      path: [...recentSteps(from.path, time), { x, y, time }],
    }
    event.currentTarget.style.cursor = 'grabbing'
    if (isNote) stage.current?.drag(dx, dy)
    else stage.current?.move(dx, dy)
  }
  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = held.current
    held.current = null
    if (from?.isNote) stage.current?.letGo(speedOf(from.path, event.timeStamp))
    const note = point(event)
    if (from?.isMoving === false && note !== null) onOpen(note)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const actions: Partial<Record<string, () => void>> = {
      ArrowLeft: () => stage.current?.move(ARROW_STEP, 0),
      ArrowRight: () => stage.current?.move(-ARROW_STEP, 0),
      ArrowUp: () => stage.current?.move(0, ARROW_STEP),
      ArrowDown: () => stage.current?.move(0, -ARROW_STEP),
      '+': () => stage.current?.zoom(STEP),
      '=': () => stage.current?.zoom(STEP),
      '-': () => stage.current?.zoom(1 / STEP),
      '0': () => stage.current?.fit(),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    action()
  }

  return (
    <div className="relative min-h-0 flex-1">
      <canvas
        ref={canvas}
        role="img"
        tabIndex={0}
        aria-label={t('graph.label', { notes: graph.notes.length, links: graph.links.length })}
        className="focus-visible:outline-ring absolute inset-0 size-full touch-none font-sans focus-visible:outline-2 focus-visible:-outline-offset-2"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const { clientX: x, clientY: y } = event
          held.current = { x, y, isNote: false, isMoving: false, path: [] }
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          held.current = null
          stage.current?.letGo({ x: 0, y: 0 })
        }}
        onPointerLeave={() => stage.current?.point(null)}
        onKeyDown={onKeyDown}
      />
      <div className="bg-popover absolute top-3 right-4 flex rounded-md border p-0.5">
        <IconButton label={t('graph.zoomOut')} onClick={() => stage.current?.zoom(1 / STEP)}>
          <Minus aria-hidden />
        </IconButton>
        <IconButton label={t('graph.zoomIn')} onClick={() => stage.current?.zoom(STEP)}>
          <Plus aria-hidden />
        </IconButton>
        <IconButton label={t('graph.fit')} onClick={() => stage.current?.fit()}>
          <Maximize aria-hidden />
        </IconButton>
      </div>
    </div>
  )
}
