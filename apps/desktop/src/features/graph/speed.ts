export const TICK = 1000 / 60

const LAST_MOMENT = 80
const FASTEST = 30

export interface Step {
  readonly x: number
  readonly y: number
  readonly time: number
}

export const recentSteps = (path: readonly Step[], now: number) =>
  path.filter(({ time }) => now - time <= LAST_MOMENT)

export function speedOf(path: readonly Step[], now: number): { x: number; y: number } {
  const recent = recentSteps(path, now)
  const [first, last] = [recent[0], recent.at(-1)]
  if (!first || !last || now <= first.time) return { x: 0, y: 0 }
  const ticks = (now - first.time) / TICK
  const [x, y] = [(last.x - first.x) / ticks, (last.y - first.y) / ticks]
  const slowed = Math.min(1, FASTEST / (Math.hypot(x, y) || 1))
  return { x: x * slowed, y: y * slowed }
}
