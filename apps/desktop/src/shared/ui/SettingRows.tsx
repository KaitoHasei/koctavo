import type { ReactNode } from 'react'

export function SettingCard({ children }: { children: ReactNode }) {
  return <div className="bg-muted/60 divide-y rounded-lg border px-4">{children}</div>
}

interface SettingRowProps {
  readonly title: ReactNode
  readonly description?: ReactNode
  readonly isPath?: boolean
  readonly children?: ReactNode
}

export function SettingRow({ title, description, isPath = false, children }: SettingRowProps) {
  return (
    <div className="flex items-center justify-between gap-6 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-medium wrap-anywhere">{title}</p>
        {description ? (
          <p className={`text-muted-foreground mt-0.5 text-sm ${isPath ? 'wrap-anywhere' : ''}`}>
            {description}
          </p>
        ) : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  )
}
