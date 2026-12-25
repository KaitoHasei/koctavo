import { BrowserWindow, type Session, session } from 'electron'

import { sortedFonts } from './font-names.ts'

const PAGE = 'https://fonts.invalid/'
const LONGEST_WAIT = 5000
const ASK = 'queryLocalFonts().then((fonts) => fonts.map(({ family }) => family))'

let reader: Session | null = null
let asked: Promise<string[]> | null = null

function sessionOfReader(): Session {
  if (reader) return reader
  const made = session.fromPartition('fonts')
  made.setPermissionRequestHandler((_contents, permission, answer) => {
    answer(permission === 'local-fonts')
  })
  made.setPermissionCheckHandler((_contents, permission) => permission === 'local-fonts')
  made.protocol.handle(
    'https',
    () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }),
  )
  reader = made
  return made
}

async function read(): Promise<string[]> {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { session: sessionOfReader(), sandbox: true, contextIsolation: true },
  })
  const tooLate = setTimeout(() => {
    window.destroy()
  }, LONGEST_WAIT)
  try {
    await window.loadURL(PAGE)
    return sortedFonts(await window.webContents.executeJavaScript(ASK, true))
  } finally {
    clearTimeout(tooLate)
    if (!window.isDestroyed()) window.destroy()
  }
}

export function installedFonts(): Promise<string[]> {
  asked ??= read().finally(() => {
    asked = null
  })
  return asked
}
