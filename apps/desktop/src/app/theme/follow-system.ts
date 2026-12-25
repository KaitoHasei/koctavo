const DARK = '(prefers-color-scheme: dark)'

export function followSystemTheme(root: HTMLElement): () => void {
  const system = window.matchMedia(DARK)
  const apply = () => {
    root.classList.toggle('dark', system.matches)
  }
  apply()
  system.addEventListener('change', apply)
  return () => {
    system.removeEventListener('change', apply)
  }
}
