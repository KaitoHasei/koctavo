import { type EditorView, WidgetType } from '@codemirror/view'

import type { Surroundings } from './surroundings'

export class TaskWidget extends WidgetType {
  readonly isDone: boolean
  readonly label: string

  constructor(isDone: boolean, label: string) {
    super()
    this.isDone = isDone
    this.label = label
  }

  override eq(other: TaskWidget): boolean {
    return other.isDone === this.isDone && other.label === this.label
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = this.isDone
    box.className = 'cm-task'
    box.tabIndex = -1
    box.setAttribute('aria-label', this.label)
    box.addEventListener('mousedown', (event) => {
      event.preventDefault()
    })
    box.addEventListener('click', (event) => {
      event.preventDefault()
      const at = view.posAtDOM(box)
      view.dispatch({ changes: { from: at + 1, to: at + 2, insert: this.isDone ? ' ' : 'x' } })
    })
    return box
  }

  override ignoreEvent(): boolean {
    return true
  }
}

interface Drawn {
  readonly url: string
  readonly width: number
  readonly height: number
}

const drawnIn = new WeakMap<Surroundings, Map<string, Drawn>>()

function drawnBefore(around: Surroundings): Map<string, Drawn> {
  const known = drawnIn.get(around) ?? new Map<string, Drawn>()
  drawnIn.set(around, known)
  return known
}

export class PictureWidget extends WidgetType {
  readonly target: string
  readonly alt: string
  readonly around: Surroundings
  readonly path: string | null

  constructor(target: string, alt: string, around: Surroundings) {
    super()
    this.target = target
    this.alt = alt
    this.around = around
    this.path = around.pictureAt(target)
  }

  override eq(other: PictureWidget): boolean {
    return (
      other.target === this.target &&
      other.alt === this.alt &&
      other.path === this.path &&
      other.around === this.around
    )
  }

  override toDOM(view: EditorView): HTMLElement {
    const frame = document.createElement('span')
    frame.className = 'cm-picture'
    const drawn = drawnBefore(this.around)
    const place = this.path ?? this.target
    const known = drawn.get(place)
    let newest: HTMLImageElement | null = null
    const missing = () => {
      newest = null
      drawn.delete(place)
      frame.textContent = `${this.around.labels.missingPicture}: ${this.target}`
      view.requestMeasure()
    }
    const load = (url: string) => {
      const image = document.createElement('img')
      newest = image
      image.alt = this.alt
      image.draggable = false
      image.addEventListener('load', () => {
        if (image !== newest) return
        const { naturalWidth: width, naturalHeight: height } = image
        drawn.set(place, { url, width, height })
        image.style.height = ''
        if (image.parentNode !== frame) frame.replaceChildren(image)
        view.requestMeasure()
      })
      image.addEventListener('error', () => {
        if (image === newest) missing()
      })
      image.src = url
      return image
    }
    if (known) {
      const image = load(known.url)
      image.width = known.width
      image.height = known.height
      frame.appendChild(image)
    }
    void this.around.pictureUrl(this.target).then((url) => {
      if (url === null) missing()
      else if (url !== known?.url) {
        const image = load(url)
        if (known) return
        image.style.height = '0'
        frame.replaceChildren(image)
      }
    }, missing)
    return frame
  }

  override ignoreEvent(): boolean {
    return false
  }
}

export class BulletWidget extends WidgetType {
  override eq(): boolean {
    return true
  }

  override toDOM(): HTMLElement {
    const bullet = document.createElement('span')
    bullet.className = 'cm-bullet'
    bullet.textContent = '•'
    return bullet
  }
}

const COPIED_FOR = 1500

export class CodeHeadWidget extends WidgetType {
  readonly language: string
  readonly code: string
  readonly around: Surroundings

  constructor(language: string, code: string, around: Surroundings) {
    super()
    this.language = language
    this.code = code
    this.around = around
  }

  override eq(other: CodeHeadWidget): boolean {
    return (
      other.language === this.language && other.code === this.code && other.around === this.around
    )
  }

  override toDOM(): HTMLElement {
    const { labels, copy } = this.around
    const head = document.createElement('span')
    head.className = 'cm-code-head'
    head.appendChild(document.createElement('span')).textContent = this.language
    const button = head.appendChild(document.createElement('button'))
    button.type = 'button'
    button.tabIndex = -1
    button.textContent = labels.copy
    button.addEventListener('mousedown', (event) => {
      event.preventDefault()
    })
    button.addEventListener('click', () => {
      copy(this.code)
      button.textContent = labels.copied
      setTimeout(() => {
        button.textContent = labels.copy
      }, COPIED_FOR)
    })
    return head
  }

  override ignoreEvent(event: Event): boolean {
    return event.target instanceof Element && event.target.closest('button') !== null
  }
}
