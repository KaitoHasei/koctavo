import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

const DESKTOP = join(import.meta.dirname, '..')
const ONLY_NAMES_OTHERS = 'radix-ui'

test('the build carries the license of every library and font it was made from', async () => {
  const { dependencies } = JSON.parse(await readFile(join(DESKTOP, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>
  }
  const libraries = Object.keys(dependencies).filter(
    (name) => !name.startsWith('@app/') && name !== ONLY_NAMES_OTHERS,
  )
  const licenses = await readFile(join(DESKTOP, 'dist', 'THIRD-PARTY-LICENSES.md'), 'utf8')
  const titles = licenses.split('\n').filter((line) => line.startsWith('## '))
  for (const name of [...libraries, '@fontsource-variable/lexend', 'tailwindcss'])
    expect(
      titles.some((title) => title.startsWith(`## ${name} `)),
      name,
    ).toBe(true)
  expect(licenses).toContain('SIL OPEN FONT LICENSE')
  expect(licenses).not.toContain('@app/')
})
