import type { ComponentProps, ReactNode } from 'react'

const LOOKS = {
  primary: 'bg-primary text-primary-foreground font-semibold hover:opacity-90',
  plain: 'border border-input bg-card text-card-foreground hover:bg-muted',
  destructive: 'border border-input bg-card text-destructive hover:bg-muted',
}

export function Button({
  look = 'plain',
  icon,
  className = '',
  children,
  ...rest
}: ComponentProps<'button'> & { look?: keyof typeof LOOKS; icon?: ReactNode }) {
  return (
    <button
      type="button"
      className={`focus-visible:outline-ring inline-flex items-center justify-center gap-2 rounded-sm px-3 py-1.5 text-sm outline-offset-2 focus-visible:outline-2 disabled:opacity-50 [&>svg]:size-4 [&>svg]:shrink-0 ${LOOKS[look]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}
