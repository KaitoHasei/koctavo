import type { Answer, Questions } from '../src/shared/bridge.ts'
import { isFontName } from './font-names.ts'
import { answer, Refusal } from './refusal.ts'
import type { Session } from './session.ts'
import { isLanguage, isTheme } from './settings.ts'
import type { Vault } from './vault.ts'

export const PICTURE_ORIGIN = 'app://vault'

type Answered<Result> = Result | Promise<Result>
type Table = {
  readonly [Name in keyof Questions]: {
    readonly takes: readonly ('text' | 'bytes')[]
    readonly answer: (
      ...given: Parameters<Questions[Name]>
    ) => Answered<ReturnType<Questions[Name]>>
  }
}

const isGiven = {
  text: (value: unknown) => typeof value === 'string',
  bytes: (value: unknown) => value instanceof Uint8Array,
}

function tableOf(session: Session): Table {
  const inVault = <T>(work: (vault: Vault) => Promise<T>): Promise<Answer<T>> =>
    answer(async () => {
      if (!session.vault) throw new Refusal('gone')
      return work(session.vault)
    })
  return {
    openLastVault: {
      takes: [],
      answer: async () => (session.vault ?? (await session.openLast()))?.list() ?? null,
    },
    chooseVault: {
      takes: [],
      answer: () => answer(async () => (await session.choose())?.list() ?? null),
    },
    createVault: {
      takes: ['text'],
      answer: (name) => answer(async () => (await session.create(name))?.list() ?? null),
    },
    vaults: { takes: [], answer: () => session.vaults() },
    openVault: {
      takes: ['text'],
      answer: (path) => answer(async () => (await session.switchTo(path)).list()),
    },
    forgetVault: {
      takes: ['text'],
      answer: (path) =>
        answer(async () => {
          await session.forget(path)
          return session.vault?.list() ?? null
        }),
    },
    list: { takes: [], answer: () => session.vault?.list() ?? null },
    read: { takes: ['text'], answer: (path) => inVault((vault) => vault.read(path)) },
    write: {
      takes: ['text', 'text', 'text'],
      answer: (path, text, base) => inVault((vault) => vault.write(path, text, base)),
    },
    create: {
      takes: ['text', 'text', 'text'],
      answer: (folder, title, text) => inVault((vault) => vault.create(folder, title, text)),
    },
    rename: {
      takes: ['text', 'text'],
      answer: (path, title) => inVault((vault) => vault.rename(path, title)),
    },
    move: {
      takes: ['text', 'text'],
      answer: (path, folder) => inVault((vault) => vault.move(path, folder)),
    },
    discard: { takes: ['text'], answer: (path) => inVault((vault) => vault.discard(path)) },
    createFolder: {
      takes: ['text', 'text'],
      answer: (parent, name) => inVault((vault) => vault.createFolder(parent, name)),
    },
    renameFolder: {
      takes: ['text', 'text'],
      answer: (path, name) => inVault((vault) => vault.renameFolder(path, name)),
    },
    discardFolder: {
      takes: ['text'],
      answer: (path) => inVault((vault) => vault.discardFolder(path)),
    },
    theme: { takes: [], answer: () => session.theme() },
    setTheme: {
      takes: ['text'],
      answer: async (theme) => {
        if (!isTheme(theme)) throw new Error('No such theme')
        await session.setTheme(theme)
        return null
      },
    },
    language: { takes: [], answer: () => session.language() },
    setLanguage: {
      takes: ['text'],
      answer: async (language) => {
        if (!isLanguage(language)) throw new Error('No such language')
        await session.setLanguage(language)
        return null
      },
    },
    font: { takes: [], answer: () => session.font() },
    setFont: {
      takes: ['text'],
      answer: async (font) => {
        if (!isFontName(font)) throw new Error('No such font')
        await session.setFont(font)
        return null
      },
    },
    fonts: { takes: [], answer: () => session.fonts() },
    copy: {
      takes: ['text'],
      answer: (text) => {
        session.copy(text)
        return null
      },
    },
    search: { takes: ['text'], answer: (query) => session.vault?.search(query) ?? [] },
    linksTo: { takes: ['text'], answer: (path) => session.vault?.linksTo(path) ?? [] },
    graph: { takes: [], answer: () => session.vault?.graph() ?? { notes: [], links: [] } },
    follow: {
      takes: ['text', 'text'],
      answer: (target, from) => session.vault?.follow(target, from) ?? null,
    },
    savePicture: {
      takes: ['text', 'bytes'],
      answer: (note, bytes) => inVault((vault) => vault.savePicture(note, bytes)),
    },
    addPicture: {
      takes: ['text', 'text', 'bytes'],
      answer: (folder, name, bytes) => inVault((vault) => vault.addPicture(folder, name, bytes)),
    },
    pictureUrl: {
      takes: ['text', 'text'],
      answer: async (target, from) => {
        const path = session.vault?.picture(target, from) ?? null
        const stamp = path && (await session.vault?.pictureStamp(path))
        if (!path || !stamp) return null
        return `${PICTURE_ORIGIN}/${path.split('/').map(encodeURIComponent).join('/')}?${stamp}`
      },
    },
  }
}

export function answersFrom(session: Session): (name: unknown, given: unknown) => unknown {
  const table = new Map(Object.entries(tableOf(session)))
  return (name, given) => {
    const question = typeof name === 'string' ? table.get(name) : undefined
    if (!question || !Array.isArray(given)) throw new Error('No such question')
    const isWellAsked =
      given.length === question.takes.length &&
      question.takes.every((kind, at) => isGiven[kind](given[at]))
    if (!isWellAsked) throw new Error('Not what this question takes')
    return (question.answer as (...given: unknown[]) => unknown)(...(given as unknown[]))
  }
}
