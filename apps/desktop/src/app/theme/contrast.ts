function channels(color: string): [number, number, number] {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1]
  if (!hex) throw new Error(`Unsupported color: ${color}`)
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex
  const n = Number.parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance(color: string): number {
  const [lr, lg, lb] = channels(color).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(fg)
  const b = luminance(bg)
  const [light, dark] = a > b ? [a, b] : [b, a]
  return (light + 0.05) / (dark + 0.05)
}

export function readThemeColors(
  css: string,
  base: Record<string, string> = {},
  selector = ':root',
): Record<string, string> {
  const block = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`)
  const root = block.exec(css)?.[1] ?? ''
  const hex = root.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g)
  const refs = root.matchAll(/--([a-z-]+):\s*var\(--([a-z-]+)\)\s*;/g)
  const colors = Object.fromEntries([...hex].map(([, name = '', value = '']) => [name, value]))
  for (const [, name = '', target = ''] of refs) {
    const value = base[target]
    if (value === undefined) throw new Error(`Unresolved variable --${target} (for --${name})`)
    colors[name] = value
  }
  return colors
}
