export type Kind = 'note' | 'picture' | 'graph'

export interface Tab {
  readonly id: number
  readonly kind: Kind
  readonly path: string
}

export function neighbourOf(
  tabs: readonly Tab[],
  id: number | null,
  isLeft: (tab: Tab) => boolean,
): Tab | null {
  const at = tabs.findIndex((tab) => tab.id === id)
  if (at === -1) return null
  return tabs.slice(at + 1).find(isLeft) ?? tabs.slice(0, at).findLast(isLeft) ?? null
}

export function tabAfter(tabs: readonly Tab[], id: number | null, by: number): Tab | null {
  const at = tabs.findIndex((tab) => tab.id === id)
  const from = at === -1 && by < 0 ? 0 : at
  return tabs[(from + by + tabs.length) % tabs.length] ?? null
}
