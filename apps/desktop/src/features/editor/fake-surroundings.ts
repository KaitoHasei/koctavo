import type { Surroundings } from './surroundings'

const nothing = () => undefined

export const LABELS: Surroundings['labels'] = {
  task: '',
  missingPicture: '',
  copy: 'Copy',
  copied: 'Copied',
  plainCode: '',
  table: {
    menu: 'Menu',
    addRow: 'Add row',
    addColumn: 'Add column',
    rowAbove: 'Row above',
    rowBelow: 'Row below',
    columnLeft: 'Column left',
    columnRight: 'Column right',
    alignLeft: 'Left',
    alignCenter: 'Center',
    alignRight: 'Right',
    deleteRow: 'Delete row',
    deleteColumn: 'Delete column',
    deleteTable: 'Delete table',
  },
  formats: {
    bar: 'Format',
    bold: { label: 'Bold', shortcut: 'Ctrl+B' },
    italic: { label: 'Italic' },
    underline: { label: 'Underline' },
    strike: { label: 'Strike' },
    code: { label: 'Code' },
    link: { label: 'Link' },
    heading1: { label: 'Heading 1' },
    heading2: { label: 'Heading 2' },
    heading3: { label: 'Heading 3' },
    bullets: { label: 'Bullets' },
    numbers: { label: 'Numbers' },
    tasks: { label: 'Tasks' },
    unlink: { label: 'Remove link' },
    address: 'Address',
    refused: 'Not an address',
  },
}

export const fakeSurroundings = (some: Partial<Surroundings> = {}): Surroundings => ({
  pictureAt: () => null,
  exists: () => true,
  pictureUrl: () => Promise.resolve(null),
  copy: nothing,
  follow: nothing,
  openTableMenu: nothing,
  labels: LABELS,
  ...some,
})
