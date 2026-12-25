const DEEPEST = 24
const FAR_ENOUGH = 0.81

interface Cell {
  mass: number
  x: number
  y: number
  readonly size: number
  readonly quarters: (Cell | undefined)[]
  point: number
}

export type Push = (x: number, y: number, mass: number) => void

export function pointsFrom(xs: Float64Array, ys: Float64Array) {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (let at = 0; at < xs.length; at += 1) {
    left = Math.min(left, xs[at] ?? 0)
    right = Math.max(right, xs[at] ?? 0)
    top = Math.min(top, ys[at] ?? 0)
    bottom = Math.max(bottom, ys[at] ?? 0)
  }
  const size = Math.max(right - left, bottom - top, 1)
  const cellOf = (width: number): Cell => ({
    mass: 0,
    x: 0,
    y: 0,
    size: width,
    quarters: [],
    point: -1,
  })
  const root = cellOf(size)

  function add(point: number): void {
    const x = xs[point] ?? 0
    const y = ys[point] ?? 0
    let cell = root
    let cellLeft = left
    let cellTop = top
    for (let depth = 0; ; depth += 1) {
      const settled = cell.point
      const isEmpty = cell.mass === 0
      cell.x = (cell.x * cell.mass + x) / (cell.mass + 1)
      cell.y = (cell.y * cell.mass + y) / (cell.mass + 1)
      cell.mass += 1
      if (isEmpty) {
        cell.point = point
        return
      }
      if (depth === DEEPEST) {
        cell.point = -1
        return
      }
      const half = cell.size / 2
      const quarterOf = (px: number, py: number) =>
        (px >= cellLeft + half ? 1 : 0) + (py >= cellTop + half ? 2 : 0)
      if (settled !== -1) {
        cell.point = -1
        const sx = xs[settled] ?? 0
        const sy = ys[settled] ?? 0
        cell.quarters[quarterOf(sx, sy)] = {
          ...cellOf(half),
          mass: 1,
          x: sx,
          y: sy,
          point: settled,
        }
      }
      const quarter = quarterOf(x, y)
      const next = (cell.quarters[quarter] ??= cellOf(half))
      cellLeft += quarter % 2 === 1 ? half : 0
      cellTop += quarter > 1 ? half : 0
      cell = next
    }
  }
  for (let point = 0; point < xs.length; point += 1) add(point)

  return function eachFrom(point: number, push: Push): void {
    const x = xs[point] ?? 0
    const y = ys[point] ?? 0
    const visit = (cell: Cell) => {
      if (cell.point === point) return
      const far = (cell.x - x) ** 2 + (cell.y - y) ** 2
      if (cell.quarters.length === 0 || cell.size ** 2 < FAR_ENOUGH * far) {
        push(cell.x, cell.y, cell.mass)
        return
      }
      for (const quarter of cell.quarters) if (quarter) visit(quarter)
    }
    visit(root)
  }
}
