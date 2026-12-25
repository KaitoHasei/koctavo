import { contextBridge, ipcRenderer } from 'electron'

import type { Bridge, Questions } from '../src/shared/bridge.ts'

const PLATFORMS: Partial<Record<NodeJS.Platform, Bridge['platform']>> = {
  darwin: 'mac',
  win32: 'windows',
}

const ask =
  <Name extends keyof Questions>(name: Name) =>
  (...given: Parameters<Questions[Name]>) =>
    ipcRenderer.invoke('ask', name, given) as Promise<ReturnType<Questions[Name]>>

const bridge: Bridge = {
  platform: PLATFORMS[process.platform] ?? 'other',
  openLastVault: ask('openLastVault'),
  chooseVault: ask('chooseVault'),
  createVault: ask('createVault'),
  vaults: ask('vaults'),
  openVault: ask('openVault'),
  forgetVault: ask('forgetVault'),
  list: ask('list'),
  read: ask('read'),
  write: ask('write'),
  create: ask('create'),
  rename: ask('rename'),
  move: ask('move'),
  discard: ask('discard'),
  createFolder: ask('createFolder'),
  renameFolder: ask('renameFolder'),
  discardFolder: ask('discardFolder'),
  theme: ask('theme'),
  setTheme: ask('setTheme'),
  language: ask('language'),
  setLanguage: ask('setLanguage'),
  font: ask('font'),
  setFont: ask('setFont'),
  fonts: ask('fonts'),
  copy: ask('copy'),
  search: ask('search'),
  linksTo: ask('linksTo'),
  graph: ask('graph'),
  follow: ask('follow'),
  savePicture: ask('savePicture'),
  addPicture: ask('addPicture'),
  pictureUrl: ask('pictureUrl'),
  onChange: (listener) => {
    const heard = (_event: unknown, paths: string[]) => {
      listener(paths)
    }
    ipcRenderer.on('changed', heard)
    return () => {
      ipcRenderer.off('changed', heard)
    }
  },
  beforeClose: (save) => {
    ipcRenderer.removeAllListeners('closing')
    ipcRenderer.on('closing', () => {
      void save()
        .catch(() => false)
        .then((isSaved) => {
          ipcRenderer.send('saved', isSaved)
        })
    })
    ipcRenderer.send('saves')
  },
}

contextBridge.exposeInMainWorld('bridge', bridge)
