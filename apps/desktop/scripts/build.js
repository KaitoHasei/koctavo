import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { build } from 'vite'

const root = join(import.meta.dirname, '..')

for (const configFile of ['vite.electron.config.ts', 'vite.config.ts'])
  await build({ root, configFile: join(root, configFile), logLevel: 'warn' })

const collected = join(root, 'dist', 'window', 'licenses.md')
const tailwind = join(root, 'node_modules', 'tailwindcss')
const { version, license } = JSON.parse(await readFile(join(tailwind, 'package.json'), 'utf8'))
const sections = [
  (await readFile(collected, 'utf8')).trim(),
  `## tailwindcss - ${version} (${license})`,
  (await readFile(join(tailwind, 'LICENSE'), 'utf8')).trim(),
]
await writeFile(join(root, 'dist', 'THIRD-PARTY-LICENSES.md'), `${sections.join('\n\n')}\n`)
await rm(collected)
