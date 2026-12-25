import type { TFunction } from 'i18next'
import {
  CodeXml,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  ListTodo,
  Table,
} from 'lucide-react'

import type { BarLabels, Block, TableLabels } from '../features/editor'
import { en } from './locales/en'

export const phrasesIn = (t: TFunction): Record<string, string> =>
  Object.fromEntries(Object.keys(en.find).map((phrase) => [phrase, t(`find.${phrase}`)]))

export const tableLabelsIn = (t: TFunction): TableLabels => ({
  menu: t('table.menu'),
  addRow: t('table.addRow'),
  addColumn: t('table.addColumn'),
  rowAbove: t('table.rowAbove'),
  rowBelow: t('table.rowBelow'),
  columnLeft: t('table.columnLeft'),
  columnRight: t('table.columnRight'),
  alignLeft: t('table.alignLeft'),
  alignCenter: t('table.alignCenter'),
  alignRight: t('table.alignRight'),
  deleteRow: t('table.deleteRow'),
  deleteColumn: t('table.deleteColumn'),
  deleteTable: t('table.deleteTable'),
})

export function formatLabelsIn(t: TFunction, isMac: boolean): BarLabels {
  const command = isMac ? '⌘' : 'Ctrl+'
  const shifted = isMac ? '⇧⌘' : 'Ctrl+Shift+'
  return {
    bar: t('formats.bar'),
    bold: { label: t('formats.bold'), shortcut: `${command}B` },
    italic: { label: t('formats.italic'), shortcut: `${command}I` },
    underline: { label: t('formats.underline'), shortcut: `${command}U` },
    strike: { label: t('formats.strike'), shortcut: `${shifted}X` },
    code: { label: t('formats.code'), shortcut: `${command}E` },
    link: { label: t('formats.link'), shortcut: `${command}K` },
    unlink: { label: t('formats.unlink') },
    heading1: { label: t('blocks.heading1'), shortcut: `${command}1` },
    heading2: { label: t('blocks.heading2'), shortcut: `${command}2` },
    heading3: { label: t('blocks.heading3'), shortcut: `${command}3` },
    numbers: { label: t('blocks.numbers'), shortcut: `${shifted}7` },
    bullets: { label: t('blocks.bullets'), shortcut: `${shifted}8` },
    tasks: { label: t('blocks.tasks'), shortcut: `${shifted}9` },
    address: t('formats.address'),
    refused: t('formats.refused'),
  }
}

export function blocksIn(t: TFunction): Block[] {
  const column = t('blocks.column')
  return [
    { icon: Heading1, label: t('blocks.heading1'), template: '# ${}' },
    { icon: Heading2, label: t('blocks.heading2'), template: '## ${}' },
    { icon: Heading3, label: t('blocks.heading3'), template: '### ${}' },
    { icon: List, label: t('blocks.bullets'), template: '- ${}' },
    { icon: ListOrdered, label: t('blocks.numbers'), template: '1. ${}' },
    { icon: ListTodo, label: t('blocks.tasks'), template: '- [ ] ${}' },
    {
      icon: Table,
      label: t('blocks.table'),
      standsAlone: true,
      template: `| \${${column} 1} | ${column} 2 |\n| --- | --- |\n|  |  |\n`,
    },
    { icon: CodeXml, label: t('blocks.code'), template: '```${1}\n${2}\n```\n' },
  ]
}
