import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  Menu,
  nativeTheme,
  protocol,
  screen,
  session,
  shell,
} from 'electron'

import { opensInBrowser } from '../src/shared/web-links.ts'
import { closeOnceSaved } from './closing.ts'
import { installedFonts } from './fonts.ts'
import { mayAsk } from './navigation.ts'
import { pictureType } from './picture-type.ts'
import { answersFrom, PICTURE_ORIGIN } from './questions.ts'
import { Session } from './session.ts'
import { boundsOnScreens, inside, type WindowPlace } from './window-place.ts'
import { CONTENT_POLICY, WINDOW_ORIGIN, windowFile } from './window-files.ts'

const WINDOW_FILES = join(__dirname, '..', 'window')
const DEV_SERVER = app.isPackaged ? undefined : process.env.DEV_SERVER_URL

const DATA = app.isPackaged ? undefined : process.env.KOCTAVO_DATA

if (DATA) app.setPath('userData', DATA)

const PAUSE_BEFORE_KEEPING = 500

let isMaximizedBeneath = false

let main: BrowserWindow | null = null
let savesBeforeClosing = false
let isQuitting = false
let answerSaved: ((isSaved: boolean) => void) | null = null

const vaults = new Session({
  stateFile: join(app.getPath('userData'), 'state.json'),
  chooseFolder: async () => {
    if (!main) return null
    const { filePaths } = await dialog.showOpenDialog(main, {
      properties: ['openDirectory', 'createDirectory'],
    })
    return filePaths[0] ?? null
  },
  discardFile: (path) => shell.trashItem(path),
  announce: (paths) => main?.webContents.send('changed', paths),
  applyTheme: (theme) => {
    nativeTheme.themeSource = theme
  },
  copyText: (text) => {
    void clipboard.writeText(text)
  },
  listFonts: installedFonts,
})

function isFromTheWindow({ senderFrame }: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const origin = DEV_SERVER ? new URL(DEV_SERVER).origin : WINDOW_ORIGIN
  return main !== null && mayAsk(senderFrame, main.webContents.mainFrame, origin)
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true } },
])

async function servePicture(url: string): Promise<Response> {
  const path = decodeURIComponent(new URL(url).pathname.slice(1))
  const bytes = await vaults.vault?.readPicture(path)
  const type = bytes && pictureType(bytes)
  if (!bytes || !type) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': type === 'jpg' ? 'image/jpeg' : `image/${type}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    },
  })
}

async function serve(request: Request): Promise<Response> {
  if (request.url.startsWith(`${PICTURE_ORIGIN}/`))
    return servePicture(request.url).catch(() => new Response(null, { status: 404 }))
  const file = windowFile(WINDOW_FILES, request.url)
  const body = file && (await readFile(file.path).catch(() => null))
  if (!body) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(body), {
    headers: { 'Content-Type': file.type, 'Content-Security-Policy': CONTENT_POLICY },
  })
}

function placeOf(window: BrowserWindow): WindowPlace | null {
  if (window.isDestroyed() || window.isMinimized()) return null
  const isFullScreen = window.isFullScreen()
  if (!isFullScreen) isMaximizedBeneath = window.isMaximized()
  const isMaximized = isMaximizedBeneath
  const bounds = window.getNormalBounds()
  const { workArea } = screen.getDisplayMatching(window.getBounds())
  return {
    bounds: isMaximized || isFullScreen ? inside(bounds, workArea) : bounds,
    isMaximized,
    isFullScreen,
  }
}

function turnFullScreen(window: BrowserWindow): void {
  const isFullScreen = window.isFullScreen()
  if (!isFullScreen) isMaximizedBeneath = window.isMaximized()
  window.setFullScreen(!isFullScreen)
}

async function keepPlaceOf(window: BrowserWindow): Promise<void> {
  const place = placeOf(window)
  if (place) await vaults.keepWindowPlace(place)
}

function rememberPlaceOf(window: BrowserWindow): void {
  let timer: NodeJS.Timeout | undefined
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void keepPlaceOf(window), PAUSE_BEFORE_KEEPING)
  }
  window.on('move', soon)
  window.on('resize', soon)
  window.on('maximize', soon)
  window.on('unmaximize', soon)
  window.on('enter-full-screen', soon)
  window.on('leave-full-screen', soon)
  window.on('closed', () => {
    clearTimeout(timer)
  })
}

function boundsFor(place: WindowPlace | null) {
  if (!place) return null
  const screens = screen.getAllDisplays().map(({ workArea }) => workArea)
  return boundsOnScreens(place.bounds, screens, screen.getPrimaryDisplay().workArea)
}

async function openWindow(): Promise<void> {
  const place = await vaults.windowPlace()
  const bounds = boundsFor(place)
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    ...bounds,
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  main = window
  window.setMenuBarVisibility(false)
  if (bounds) window.setBounds(bounds)
  savesBeforeClosing = false
  let isStuck = false
  window.on('unresponsive', () => {
    isStuck = true
  })
  window.on('responsive', () => {
    isStuck = false
  })
  window.webContents.on('did-navigate', () => {
    savesBeforeClosing = false
    answerSaved?.(false)
  })
  window.webContents.on('render-process-gone', () => {
    answerSaved?.(false)
  })
  window.on('focus', () => void vaults.lookAgain())
  closeOnceSaved(window, {
    canAnswer: () => savesBeforeClosing && !isStuck && !window.webContents.isCrashed(),
    askToSave: () =>
      new Promise((resolve) => {
        answerSaved = resolve
        window.webContents.send('closing')
      }),
    settled: () => Promise.all([vaults.vault?.settled(), keepPlaceOf(window)]),
    closed: () => {
      if (isQuitting) app.quit()
    },
    stayed: () => {
      isQuitting = false
    },
  })
  window.on('closed', () => {
    main = null
  })
  window.webContents.on('before-input-event', (event, { type, key, isAutoRepeat }) => {
    if (key !== 'F11' || process.platform === 'darwin') return
    event.preventDefault()
    if (type === 'keyDown' && !isAutoRepeat) turnFullScreen(window)
  })
  window.once('ready-to-show', () => {
    isMaximizedBeneath = place?.isMaximized === true
    if (isMaximizedBeneath) window.maximize()
    if (place?.isFullScreen) window.setFullScreen(true)
    rememberPlaceOf(window)
    window.show()
  })
  await window.loadURL(DEV_SERVER ?? `${WINDOW_ORIGIN}/index.html`)
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event) => {
    event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
  contents.setWindowOpenHandler(({ url }) => {
    if (opensInBrowser(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('second-instance', () => {
  if (main?.isMinimized()) main.restore()
  main?.focus()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void openWindow()
})

async function start(): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }
  await app.whenReady()
  const answerTo = answersFrom(vaults)
  ipcMain.handle('ask', (event, name: unknown, given: unknown) => {
    if (!isFromTheWindow(event)) throw new Error('Only the window may ask')
    return answerTo(name, given)
  })
  ipcMain.on('saves', (event) => {
    if (isFromTheWindow(event)) savesBeforeClosing = true
  })
  ipcMain.on('saved', (event, isSaved: unknown) => {
    if (isFromTheWindow(event)) answerSaved?.(isSaved === true)
  })
  if (!DEV_SERVER)
    Menu.setApplicationMenu(
      process.platform === 'darwin'
        ? Menu.buildFromTemplate([
            { role: 'appMenu' },
            { role: 'editMenu' },
            { role: 'windowMenu' },
          ])
        : null,
    )
  protocol.handle('app', serve)
  session.defaultSession.setSpellCheckerEnabled(false)
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => {
    answer(false)
  })
  session.defaultSession.setPermissionCheckHandler(() => false)
  nativeTheme.themeSource = await vaults.theme()
  await openWindow()
}

void start()
