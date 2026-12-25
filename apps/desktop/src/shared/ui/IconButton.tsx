import type { ComponentProps, ReactNode } from 'react'

export function IconButton({
  label,
  shortcut,
  children,
  ...rest
}: ComponentProps<'button'> & { label: string; shortcut?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className="text-muted-foreground hover:bg-card hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground focus-visible:outline-ring rounded-sm p-1.5 focus-visible:outline-2 disabled:pointer-events-none disabled:opacity-40 [&>svg]:size-4"
      {...rest}
    >
      {children}
    </button>
  )
}
