import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

export default function build() {
  const root = join(import.meta.dirname, '..')
  execFileSync(process.execPath, ['scripts/build.js'], { cwd: root, stdio: 'inherit' })
}
