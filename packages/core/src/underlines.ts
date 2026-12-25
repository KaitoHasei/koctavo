import { withoutCode } from './links.ts'

export interface Underline {
  readonly from: number
  readonly to: number
}

export const UNDERLINE = { open: '<u>', close: '</u>' } as const

const UNDERLINED = /<u>(?:(?!<\/?u>|\n[ \t\r]*\n)[\s\S])+<\/u>/g

export function findUnderlines(text: string): Underline[] {
  if (!text.includes(UNDERLINE.open)) return []
  return [...withoutCode(text).matchAll(UNDERLINED)].map(({ index, 0: found }) => ({
    from: index,
    to: index + found.length,
  }))
}
