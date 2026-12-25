export type Problem =
  | 'changed'
  | 'unsaved'
  | 'gone'
  | 'taken'
  | 'name'
  | 'not-text'
  | 'not-picture'
  | 'too-large'
  | 'disk'

export type Answer<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: Problem }

export interface Listing {
  readonly id: string
  readonly name: string
  readonly folders: readonly string[]
  readonly notes: readonly string[]
  readonly pictures: readonly string[]
}

export interface NoteText {
  readonly text: string
  readonly version: string
}

export interface Renamed {
  readonly path: string
  readonly rewritten: readonly string[]
  readonly skipped: readonly string[]
}

export type Theme = 'system' | 'light' | 'dark'

export type Language = 'vi' | 'en'

export interface KnownVault {
  readonly path: string
  readonly name: string
  readonly isOpen: boolean
}

export interface SearchResult {
  readonly path: string
  readonly snippet: string | null
}

export interface Graph {
  readonly notes: readonly string[]
  readonly links: readonly (readonly [number, number])[]
}

export interface Questions {
  openLastVault: () => Listing | null
  chooseVault: () => Answer<Listing | null>
  createVault: (name: string) => Answer<Listing | null>
  vaults: () => readonly KnownVault[]
  openVault: (path: string) => Answer<Listing>
  forgetVault: (path: string) => Answer<Listing | null>
  list: () => Listing | null
  read: (path: string) => Answer<NoteText>
  write: (path: string, text: string, base: string) => Answer<{ readonly version: string }>
  create: (folder: string, title: string, text: string) => Answer<{ readonly path: string }>
  rename: (path: string, title: string) => Answer<Renamed>
  move: (path: string, folder: string) => Answer<Renamed>
  discard: (path: string) => Answer<null>
  createFolder: (parent: string, name: string) => Answer<{ readonly path: string }>
  renameFolder: (path: string, name: string) => Answer<Renamed>
  discardFolder: (path: string) => Answer<null>
  theme: () => Theme
  setTheme: (theme: Theme) => null
  language: () => Language
  setLanguage: (language: Language) => null
  font: () => string
  setFont: (font: string) => null
  fonts: () => readonly string[]
  copy: (text: string) => null
  search: (query: string) => readonly SearchResult[]
  linksTo: (path: string) => readonly string[]
  graph: () => Graph
  follow: (target: string, from: string) => string | null
  savePicture: (note: string, bytes: Uint8Array) => Answer<{ readonly name: string }>
  addPicture: (folder: string, name: string, bytes: Uint8Array) => Answer<{ readonly path: string }>
  pictureUrl: (target: string, from: string) => string | null
}

type Asked = {
  readonly [Name in keyof Questions]: (
    ...given: Parameters<Questions[Name]>
  ) => Promise<ReturnType<Questions[Name]>>
}

export interface Bridge extends Asked {
  readonly platform: 'mac' | 'windows' | 'other'
  readonly onChange: (listener: (paths: readonly string[]) => void) => () => void
  readonly beforeClose: (save: () => Promise<boolean>) => void
}

declare global {
  interface Window {
    readonly bridge: Bridge
  }
}
