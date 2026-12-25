import type { Alignment, TableAction } from '@app/core'

import type { LineKind } from './line-kinds'
import type { Format } from './spans'

export interface TableMenuRequest {
  readonly at: { readonly x: number; readonly y: number }
  readonly alignment: Alignment
  readonly can: (action: TableAction) => boolean
  readonly run: (action: TableAction) => void
  readonly close: () => void
}

export type TableLabels = Readonly<Record<TableAction | 'menu' | 'addRow' | 'addColumn', string>>

export interface Named {
  readonly label: string
  readonly shortcut?: string
}

export type BarLabels = Readonly<Record<Format | LineKind | 'link' | 'unlink', Named>> & {
  readonly bar: string
  readonly address: string
  readonly refused: string
}

export interface Surroundings {
  readonly exists: (target: string) => boolean
  readonly pictureAt: (target: string) => string | null
  readonly pictureUrl: (target: string) => Promise<string | null>
  readonly copy: (text: string) => void
  readonly follow: (target: string) => void
  readonly openTableMenu: (request: TableMenuRequest) => void
  readonly labels: {
    readonly task: string
    readonly missingPicture: string
    readonly copy: string
    readonly copied: string
    readonly plainCode: string
    readonly table: TableLabels
    readonly formats: BarLabels
  }
}
