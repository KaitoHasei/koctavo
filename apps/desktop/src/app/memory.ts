export interface Remembered {
  readonly editor: unknown
  readonly scrolled: number
  readonly showsSource: boolean
}

export type Memory = Map<number, Remembered>

export function forgetClosed(memory: Memory, tabs: readonly { readonly id: number }[]): void {
  const open = new Set(tabs.map(({ id }) => id))
  for (const id of [...memory.keys()]) if (!open.has(id)) memory.delete(id)
}
