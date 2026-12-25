export function startNaming(field: HTMLInputElement | null): void {
  field?.focus()
  field?.select()
}

export function startWriting(): void {
  document.querySelector<HTMLElement>('main [data-focused] [contenteditable]')?.focus()
}

export function goToPane(): void {
  const pane = document.querySelector('main [data-focused]')
  const place =
    pane?.querySelector<HTMLElement>('[contenteditable], [data-panel]:not([hidden]) canvas') ??
    pane?.querySelector<HTMLElement>('[data-panel]')
  place?.focus()
}

export function startNamingShown(): void {
  startNaming(document.querySelector<HTMLInputElement>('main [data-focused] [data-title]'))
}

export function finishTyping(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

export function returnIfLost(path: string): void {
  if (document.activeElement === null || document.activeElement === document.body)
    returnToTree(path)
}

export function returnToTree(path: string): void {
  const rows = [...document.querySelectorAll<HTMLElement>('[role=tree] [role=treeitem]')]
  const row = rows.find(({ dataset }) => dataset.path === path)
  ;(row ?? rows.find(({ tabIndex }) => tabIndex === 0))?.focus()
}
