import type { Problem } from '../../shared/bridge'

const MOST_SHOWN = 4

export interface NotAdded {
  readonly title: string
  readonly problem: Problem | 'folder'
}

export type Message =
  | { readonly about: 'problem'; readonly problem: Problem; readonly title: string }
  | {
      readonly about: 'binned' | 'closed' | 'noFolder' | 'forgotten' | 'renamed' | 'folderCreated'
      readonly title: string
    }
  | { readonly about: 'moved'; readonly title: string; readonly folder: string }
  | { readonly about: 'added'; readonly count: number }
  | { readonly about: 'skipped'; readonly titles: readonly string[] }
  | { readonly about: 'notAdded'; readonly files: readonly NotAdded[] }

export interface Toast {
  readonly id: number
  readonly message: Message
}

export type Tone = 'done' | 'warning' | 'failed'

const TONES: Record<Message['about'], Tone> = {
  binned: 'done',
  forgotten: 'done',
  renamed: 'done',
  folderCreated: 'done',
  moved: 'done',
  added: 'done',
  closed: 'warning',
  noFolder: 'warning',
  skipped: 'warning',
  notAdded: 'warning',
  problem: 'failed',
}

export const toneOf = ({ about }: Message): Tone => TONES[about]

export const doneOnly = (toasts: readonly Toast[]) =>
  toasts.filter(({ message }) => toneOf(message) === 'done')

export function withToast(toasts: readonly Toast[], toast: Toast): Toast[] {
  const said = JSON.stringify(toast.message)
  const others = toasts.filter(({ message }) => JSON.stringify(message) !== said)
  if (others.length < MOST_SHOWN) return [...others, toast]
  const [least] = [...doneOnly(others), ...others]
  return [...others.filter((other) => other !== least), toast]
}
