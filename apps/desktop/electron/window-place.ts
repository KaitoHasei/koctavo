export interface Area {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface WindowPlace {
  readonly bounds: Area
  readonly isMaximized: boolean
  readonly isFullScreen: boolean
}

function areaKept(value: unknown): Area | null {
  if (typeof value !== 'object' || value === null) return null
  const { x, y, width, height } = value as Record<string, unknown>
  const isWhole = (one: unknown): one is number => Number.isSafeInteger(one)
  if (!isWhole(x) || !isWhole(y) || !isWhole(width) || !isWhole(height)) return null
  return width > 0 && height > 0 ? { x, y, width, height } : null
}

export function placeKept(value: unknown): WindowPlace | null {
  if (typeof value !== 'object' || value === null) return null
  const { bounds, isMaximized, isFullScreen } = value as Record<string, unknown>
  const area = areaKept(bounds)
  return (
    area && {
      bounds: area,
      isMaximized: isMaximized === true,
      isFullScreen: isFullScreen === true,
    }
  )
}

const shared = (from: number, size: number, otherFrom: number, otherSize: number) =>
  Math.max(0, Math.min(from + size, otherFrom + otherSize) - Math.max(from, otherFrom))

const overlap = (one: Area, other: Area) =>
  shared(one.x, one.width, other.x, other.width) * shared(one.y, one.height, other.y, other.height)

export function inside(bounds: Area, screen: Area): Area {
  const width = Math.min(bounds.width, screen.width)
  const height = Math.min(bounds.height, screen.height)
  return {
    x: Math.min(Math.max(bounds.x, screen.x), screen.x + screen.width - width),
    y: Math.min(Math.max(bounds.y, screen.y), screen.y + screen.height - height),
    width,
    height,
  }
}

const HIDDEN_BORDER = 8

const isNearlyInside = (bounds: Area, screen: Area) => {
  const { x, y, width, height } = inside(bounds, screen)
  return (
    Math.abs(bounds.x - x) <= HIDDEN_BORDER &&
    Math.abs(bounds.y - y) <= HIDDEN_BORDER &&
    bounds.width - width <= 2 * HIDDEN_BORDER &&
    bounds.height - height <= 2 * HIDDEN_BORDER
  )
}

export function boundsOnScreens(bounds: Area, screens: readonly Area[], main: Area): Area {
  const [closest] = screens.toSorted((a, b) => overlap(bounds, b) - overlap(bounds, a))
  if (closest && overlap(bounds, closest) > 0)
    return isNearlyInside(bounds, closest) ? bounds : inside(bounds, closest)
  const { width, height } = inside(bounds, main)
  return {
    x: main.x + Math.round((main.width - width) / 2),
    y: main.y + Math.round((main.height - height) / 2),
    width,
    height,
  }
}
