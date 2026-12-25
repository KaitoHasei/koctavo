import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStore } from 'zustand'

import { GraphView } from '../features/graph'
import type { Graph } from '../shared/bridge'
import type { Workspace } from './workspace/workspace'

interface GraphPaneProps {
  readonly isShown: boolean
  readonly workspace: Workspace
  readonly onOpen: (path: string) => void
}

export function GraphPane({ isShown, workspace, onOpen }: GraphPaneProps) {
  const { t } = useTranslation()
  const listing = useStore(workspace.store, (state) => state.vault)
  const current = useStore(workspace.store, (state) => state.recent[0] ?? null)
  const [graph, setGraph] = useState<Graph | null>(null)
  const [isBroken, setBroken] = useState(false)

  useEffect(() => {
    if (!isShown) return
    let isCurrent = true
    void workspace.graph().then(
      (read) => {
        if (!isCurrent) return
        setGraph(read)
        setBroken(false)
      },
      () => {
        if (isCurrent) setBroken(true)
      },
    )
    return () => {
      isCurrent = false
    }
  }, [workspace, listing, isShown])

  const words = () => {
    if (isBroken) return t('graph.broken')
    return graph?.notes.length === 0 ? t('note.empty') : null
  }
  return (
    <div hidden={!isShown} className="flex min-w-0 flex-1 flex-col [&[hidden]]:hidden">
      <h2 className="sr-only">{t('graph.title')}</h2>
      {words() === null && graph ? (
        <GraphView isShown={isShown} graph={graph} current={current} onOpen={onOpen} />
      ) : (
        <p className="text-muted-foreground m-auto max-w-md p-10 text-center">{words()}</p>
      )}
    </div>
  )
}
