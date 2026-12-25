import { logo } from '@app/brand/logo'

const ROLES = { stone: 'fill-mark-stone', accent: 'fill-mark-accent' }

export function Logo({ size }: { size: 'small' | 'large' }) {
  const isLarge = size === 'large'
  return (
    <span className="text-mark-stone flex [font-family:var(--brand-font-sans)] items-center gap-2 font-semibold">
      <svg viewBox="4 3 56 56" aria-hidden className={isLarge ? 'size-12' : 'size-5'}>
        {logo.shapes.map(({ role, points }) => (
          <polygon key={points} points={points} className={ROLES[role]} />
        ))}
      </svg>
      <span className={isLarge ? 'text-4xl' : ''}>{logo.wordmark.text}</span>
    </span>
  )
}
