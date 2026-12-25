import type { Completion } from '@codemirror/autocomplete'
import { type ComponentType, createElement } from 'react'
import { createRoot } from 'react-dom/client'

export interface WithIcon extends Completion {
  readonly icon?: ComponentType
}

const BEFORE_THE_LABEL = 20

export const optionIcon = {
  position: BEFORE_THE_LABEL,
  render: ({ icon }: WithIcon): Node | null => {
    if (!icon) return null
    const place = document.createElement('span')
    place.className = 'cm-option-icon'
    place.ariaHidden = 'true'
    createRoot(place).render(createElement(icon))
    return place
  },
}
