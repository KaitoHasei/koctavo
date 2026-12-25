import { EditorView } from '@codemirror/view'

import { type Dropped, droppedIn } from '../../shared/dropped'

const isImage = ({ type }: File) => type.startsWith('image/')

const picturesIn = (data: DataTransfer | null) => [...(data?.files ?? [])].filter(isImage)

export const picturesPasted = ({ clipboardData }: ClipboardEvent) =>
  clipboardData?.types.includes('text/plain') ? [] : picturesIn(clipboardData)

const isPaste = (event: Event): event is ClipboardEvent => event.type === 'paste'

export const bringsPictures = (event: Event) => isPaste(event) && picturesPasted(event).length > 0

export function takePictures(
  store: (picture: File) => Promise<string | null>,
  addBeside: (dropped: Dropped) => void,
) {
  const waiting = new Set<{ at: number }>()

  async function insert(view: EditorView, pictures: File[]): Promise<void> {
    const place = { at: view.state.selection.main.to }
    waiting.add(place)
    for (const picture of pictures) {
      const name = await store(picture)
      if (name === null || !view.dom.isConnected) continue
      const follows = view.state.selection.main.head === place.at
      const link = `![[${name}]]`
      view.dispatch({
        changes: { from: place.at, insert: link },
        ...(follows ? { selection: { anchor: place.at + link.length } } : {}),
      })
    }
    waiting.delete(place)
  }
  return [
    EditorView.updateListener.of(({ docChanged, changes }) => {
      if (docChanged) for (const place of waiting) place.at = changes.mapPos(place.at, 1)
    }),
    EditorView.domEventHandlers({
      paste: (event, view) => {
        const pictures = picturesPasted(event)
        if (pictures.length === 0) return false
        event.preventDefault()
        void insert(view, pictures)
        return true
      },
      drop: (event, view) => {
        if (!event.dataTransfer?.types.includes('Files')) return false
        event.preventDefault()
        const { files, folders } = droppedIn(event.dataTransfer)
        const others = files.filter((file) => !isImage(file))
        if (others.length + folders.length > 0) addBeside({ files: others, folders })
        const pictures = files.filter(isImage)
        if (pictures.length === 0) return true
        const at = view.posAtCoords({ x: event.clientX, y: event.clientY })
        if (at !== null) view.dispatch({ selection: { anchor: at } })
        void insert(view, pictures)
        return true
      },
    }),
  ]
}
