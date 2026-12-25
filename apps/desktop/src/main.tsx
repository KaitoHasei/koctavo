import '@app/brand/font'
import './app/theme/theme.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './app/App'
import { finishTyping } from './app/focus'
import { startLanguage } from './app/i18n'
import { followSystemTheme } from './app/theme/follow-system'
import { Workspace } from './app/workspace/workspace'
import { applyFont } from './shared/fonts'

async function start(root: HTMLElement): Promise<void> {
  followSystemTheme(document.documentElement)
  applyFont(document.documentElement, await window.bridge.font().catch(() => ''))
  await startLanguage(await window.bridge.language().catch(() => 'vi' as const))
  const workspace = new Workspace(window.bridge)
  createRoot(root).render(
    <StrictMode>
      <App workspace={workspace} isMac={window.bridge.platform === 'mac'} />
    </StrictMode>,
  )
  await workspace.start(finishTyping)
}

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root')
void start(root)
