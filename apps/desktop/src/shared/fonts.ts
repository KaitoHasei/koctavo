export const OWN_FONT = ''

export const fontStack = (name: string) =>
  name === OWN_FONT
    ? 'var(--brand-font-sans)'
    : `"${name.replace(/["\\]/g, '\\$&')}", var(--brand-font-sans)`

export function applyFont(page: HTMLElement, name: string): void {
  if (name === OWN_FONT) page.style.removeProperty('--app-font')
  else page.style.setProperty('--app-font', fontStack(name))
}
