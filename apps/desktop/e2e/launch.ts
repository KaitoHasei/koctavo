import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { _electron, type ElectronApplication } from '@playwright/test'

export interface Place {
  readonly root: string
  readonly data: string
  readonly remove: () => Promise<void>
}

export async function newPlace(): Promise<Place> {
  const place = await mkdtemp(join(tmpdir(), 'koctavo-app-'))
  const root = join(place, 'vault')
  const data = join(place, 'data')
  await Promise.all([mkdir(root), mkdir(data)])
  return { root, data, remove: () => rm(place, { recursive: true, force: true, maxRetries: 10 }) }
}

export function launch(
  { data }: Place,
  env: Record<string, string> = {},
): Promise<ElectronApplication> {
  return _electron.launch({
    args: [
      '-r',
      join(import.meta.dirname, 'unseen.cjs'),
      join(import.meta.dirname, '..'),
      '--lang=en',
    ],
    env: { ...process.env, KOCTAVO_DATA: data, ...env },
  })
}

export const choosing = (app: ElectronApplication, root: string) =>
  app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] })
  }, root)
