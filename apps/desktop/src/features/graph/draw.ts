import { titleOf } from '@app/core'

import type { Layout } from './layout'
import { shownRadius, type Size, type View } from './view'

const MOST_LABELS = 120
const LABEL_SIZE = 12
const LONGEST_LABEL = 28
const QUIET = 0.15

export interface Colors {
  readonly line: string
  readonly point: string
  readonly chosen: string
  readonly words: string
  readonly page: string
  readonly font: string
}

export function colorsOf(element: Element): Colors {
  const style = getComputedStyle(element)
  const value = (name: string) => style.getPropertyValue(name).trim()
  return {
    line: value('--input'),
    point: value('--muted-foreground'),
    chosen: value('--link'),
    words: value('--foreground'),
    page: value('--background'),
    font: style.fontFamily,
  }
}

const shortened = (title: string) =>
  title.length > LONGEST_LABEL ? `${title.slice(0, LONGEST_LABEL - 1).trimEnd()}…` : title

interface Scene {
  readonly layout: Layout
  readonly byDegree: readonly number[]
  readonly view: View
  readonly size: Size
  readonly colors: Colors
  readonly pointed: number | null
  readonly current: number | null
}

export function draw(context: CanvasRenderingContext2D, scene: Scene): void {
  const { layout, byDegree, view, size, colors, pointed, current } = scene
  const { graph, degrees, neighbours } = layout
  const xOf = (at: number) => (layout.x[at] ?? 0) * view.scale + view.x
  const yOf = (at: number) => (layout.y[at] ?? 0) * view.scale + view.y
  const near = pointed === null ? null : neighbours[pointed]
  const isLit = (at: number) => !near || at === pointed || near.has(at)
  const isSeen = (at: number) =>
    xOf(at) > -20 && xOf(at) < size.width + 20 && yOf(at) > -20 && yOf(at) < size.height + 20

  const lines = (isWanted: (from: number, to: number) => boolean) => {
    context.beginPath()
    for (const [from, to] of graph.links) {
      if (!isWanted(from, to)) continue
      context.moveTo(xOf(from), yOf(from))
      context.lineTo(xOf(to), yOf(to))
    }
    context.stroke()
  }
  const points = (isWanted: (at: number) => boolean, color: string) => {
    context.fillStyle = color
    context.beginPath()
    for (const at of byDegree) {
      if (!isWanted(at) || !isSeen(at)) continue
      const radius = shownRadius(degrees[at] ?? 0, view)
      context.moveTo(xOf(at) + radius, yOf(at))
      context.arc(xOf(at), yOf(at), radius, 0, 2 * Math.PI)
    }
    context.fill()
  }
  const labels = () => {
    context.font = `${LABEL_SIZE}px ${colors.font}`
    context.textAlign = 'center'
    context.textBaseline = 'top'
    context.lineWidth = 3
    context.lineJoin = 'round'
    context.strokeStyle = colors.page
    context.fillStyle = colors.words
    const taken: { left: number; right: number; top: number }[] = []
    const wanted = [
      ...(pointed === null ? [] : [pointed]),
      ...(current === null ? [] : [current]),
      ...byDegree,
    ]
    for (const at of new Set(wanted)) {
      if (taken.length === MOST_LABELS) return
      if (!isSeen(at) || !isLit(at)) continue
      const words = shortened(titleOf(graph.notes[at] ?? ''))
      const top = yOf(at) + shownRadius(degrees[at] ?? 0, view) + 4
      const half = context.measureText(words).width / 2 + 4
      const [left, right] = [xOf(at) - half, xOf(at) + half]
      const isFree = taken.every(
        (one) => right < one.left || left > one.right || Math.abs(top - one.top) > LABEL_SIZE + 4,
      )
      if (!isFree) continue
      taken.push({ left, right, top })
      context.strokeText(words, xOf(at), top)
      context.fillText(words, xOf(at), top)
    }
  }

  context.clearRect(0, 0, size.width, size.height)
  context.lineWidth = 1
  context.strokeStyle = colors.line
  context.globalAlpha = near ? QUIET : 1
  lines(() => true)
  points((at) => !isLit(at), colors.point)
  context.globalAlpha = 1
  if (near) {
    context.strokeStyle = colors.chosen
    lines((from, to) => from === pointed || to === pointed)
  }
  points((at) => isLit(at) && at !== current && at !== pointed, colors.point)
  points((at) => at === current || at === pointed, colors.chosen)
  labels()
}
