import { folderOf } from '@app/core'
import { type DragEvent, useRef, useState } from 'react'

import { droppedIn } from '../../shared/dropped'
import type { Row } from './rows'

const DRAGGED = 'application/x-koctavo-file'

interface Dragging {
  readonly rowUnder: (target: EventTarget) => Row | undefined
  readonly onMove: (path: string, folder: string) => void
  readonly onAddFiles: (folder: string, files: File[], folders: string[]) => void
}

export function useDragging({ rowUnder, onMove, onAddFiles }: Dragging) {
  const dragged = useRef<string | null>(null)
  const [target, setTarget] = useState<string | null>(null)

  const folderUnder = (event: DragEvent) => {
    const row = rowUnder(event.target)
    if (!row) return ''
    return row.kind === 'folder' ? row.path : folderOf(row.path)
  }
  const effectOn = ({ dataTransfer: { types } }: DragEvent, folder: string) => {
    if (types.includes('Files')) return 'copy'
    if (!types.includes(DRAGGED) || dragged.current === null) return null
    return folderOf(dragged.current) === folder ? null : 'move'
  }
  const stop = () => {
    setTarget(null)
  }

  return {
    target,
    ofRow: ({ kind, path }: Row) =>
      kind === 'folder'
        ? {}
        : {
            draggable: true,
            onDragStart: (event: DragEvent) => {
              dragged.current = path
              event.dataTransfer.setData(DRAGGED, path)
              event.dataTransfer.effectAllowed = 'move'
            },
            onDragEnd: () => {
              dragged.current = null
              stop()
            },
          },
    ofTree: {
      onDragOver: (event: DragEvent) => {
        const folder = folderUnder(event)
        const effect = effectOn(event, folder)
        setTarget(effect === null ? null : folder)
        if (effect === null) return
        event.preventDefault()
        event.dataTransfer.dropEffect = effect
      },
      onDragLeave: (event: DragEvent) => {
        const { currentTarget, relatedTarget } = event
        if (!(relatedTarget instanceof Node) || !currentTarget.contains(relatedTarget)) stop()
      },
      onDrop: (event: DragEvent) => {
        const folder = folderUnder(event)
        const effect = effectOn(event, folder)
        stop()
        if (effect === null) return
        event.preventDefault()
        if (effect === 'move' && dragged.current !== null) onMove(dragged.current, folder)
        else if (effect === 'copy') {
          const { files, folders } = droppedIn(event.dataTransfer)
          onAddFiles(folder, files, folders)
        }
      },
    },
  }
}
