import type { Layout } from './layout'

export interface View {
  readonly scale: number
  readonly x: number
  readonly y: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

const SMALLEST = 0.02
const LARGEST = 4
const LARGEST_FITTED = 1.4
const MARGIN = 60
const EASY_TO_HIT = 10

export const radiusOf = (degree: number) => 4 + Math.min(Math.sqrt(degree) * 1.8, 14)

export const shownRadius = (degree: number, { scale }: View) =>
  Math.max(1.5, radiusOf(degree) * Math.min(1, Math.sqrt(scale)))

const within = (scale: number, largest: number) => Math.min(Math.max(scale, SMALLEST), largest)

export function fitted({ x, y }: Pick<Layout, 'x' | 'y'>, { width, height }: Size): View {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let at = 0; at < x.length; at += 1) {
    left = Math.min(left, x[at] ?? 0)
    right = Math.max(right, x[at] ?? 0)
    top = Math.min(top, y[at] ?? 0)
    bottom = Math.max(bottom, y[at] ?? 0)
  }
  if (left > right) return { scale: 1, x: width / 2, y: height / 2 }
  const scale = within(
    Math.min(
      Math.max(width - 2 * MARGIN, 1) / Math.max(right - left, 1),
      Math.max(height - 2 * MARGIN, 1) / Math.max(bottom - top, 1),
    ),
    LARGEST_FITTED,
  )
  return {
    scale,
    x: width / 2 - ((left + right) / 2) * scale,
    y: height / 2 - ((top + bottom) / 2) * scale,
  }
}

export function zoomed(view: View, by: number, x: number, y: number): View {
  const scale = within(view.scale * by, LARGEST)
  const grown = scale / view.scale
  return { scale, x: x - (x - view.x) * grown, y: y - (y - view.y) * grown }
}

export const moved = (view: View, dx: number, dy: number): View => ({
  ...view,
  x: view.x + dx,
  y: view.y + dy,
})

export function noteAt(layout: Layout, view: View, x: number, y: number): number | null {
  let found: number | null = null
  let nearest = Infinity
  for (let at = 0; at < layout.x.length; at += 1) {
    const far = Math.hypot(
      (layout.x[at] ?? 0) * view.scale + view.x - x,
      (layout.y[at] ?? 0) * view.scale + view.y - y,
    )
    const reach = Math.max(shownRadius(layout.degrees[at] ?? 0, view) + 3, EASY_TO_HIT)
    if (far > reach || far >= nearest) continue
    nearest = far
    found = at
  }
  return found
}
