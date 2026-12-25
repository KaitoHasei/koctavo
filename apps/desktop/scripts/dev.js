import { spawn } from 'node:child_process'
import { join } from 'node:path'

import electron from 'electron'
import { build, createServer } from 'vite'

const root = join(import.meta.dirname, '..')
const server = await createServer({ root, configFile: join(root, 'vite.config.ts') })
await server.listen()

let app = null
let closing = false

function start() {
  const running = spawn(electron, ['.'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, DEV_SERVER_URL: server.resolvedUrls.local[0] },
  })
  running.on('exit', () => {
    if (app === running) void stop()
  })
  app = running
}

async function stop() {
  if (closing) return
  closing = true
  await server.close()
  process.exit(0)
}

const watcher = await build({
  root,
  configFile: join(root, 'vite.electron.config.ts'),
  logLevel: 'warn',
  build: { watch: {} },
})
watcher.on('event', ({ code }) => {
  if (code !== 'END') return
  const previous = app
  start()
  previous?.kill()
})
