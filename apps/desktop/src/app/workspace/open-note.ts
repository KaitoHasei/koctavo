import { followRewriting } from '@app/core'

import type { NoteText } from '../../shared/bridge'

export type Start = 'title' | 'text' | 'nowhere'

export type Trouble =
  | { readonly kind: 'changed'; readonly theirs: NoteText }
  | { readonly kind: 'gone' }
  | { readonly kind: 'disk' }

export interface OpenNote {
  readonly startsAt: Start
  readonly opened: number
  readonly path: string
  readonly text: string
  readonly saved: string
  readonly version: string
  readonly revision: number
  readonly trouble: Trouble | null
}

export const isDirty = (note: OpenNote | null): note is OpenNote =>
  note !== null && note.text !== note.saved

export const taking = (note: OpenNote, theirs: NoteText): OpenNote => ({
  ...note,
  text: theirs.text,
  saved: theirs.text,
  version: theirs.version,
  revision: note.revision + 1,
  trouble: null,
})

export function meeting(note: OpenNote, theirs: NoteText): OpenNote {
  if (theirs.text === note.text || theirs.text === note.saved)
    return { ...note, saved: theirs.text, version: theirs.version, trouble: null }
  return isDirty(note) ? { ...note, trouble: { kind: 'changed', theirs } } : taking(note, theirs)
}

export function meetingOwnRewriting(note: OpenNote, theirs: NoteText): OpenNote {
  const text = isDirty(note) ? followRewriting(note.saved, theirs.text, note.text) : null
  if (text === null) return meeting(note, theirs)
  return { ...taking(note, theirs), text }
}
