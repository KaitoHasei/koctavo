export interface NoteLink {
  readonly from: number
  readonly to: number
  readonly target: string
  readonly heading: string | null
  readonly alias: string | null
  readonly embeds: boolean
}

const LINK = /(!?)\[\[([^[\]|#\n]*)(?:#([^[\]|\n]*))?(?:\|([^[\]\n]*))?\]\]/g
const FENCE = /^ {0,3}(`{3,}|~{3,})([^\r]*)\r?$/
const INLINE_CODE = /(?<!`)(`+)(?!`)((?:(?!\n[ \t\r]*\n)[\s\S])*?)(?<!`)\1(?!`)/g

export const isLinkable = (title: string) => !/[[\]|#\n]/.test(title)

const blank = (text: string) => text.replace(/[^\n]/g, ' ')

export function withoutFences(text: string): string {
  let open: string | null = null
  return text
    .split('\n')
    .map((line) => {
      const [, marks = '', rest = ''] = FENCE.exec(line) ?? []
      if (open === null) {
        if (marks === '' || (marks.startsWith('`') && rest.includes('`'))) return line
        open = marks
        return blank(line)
      }
      if (marks.startsWith(open) && rest.trim() === '') open = null
      return blank(line)
    })
    .join('\n')
}

export const withoutCode = (text: string) => withoutFences(text).replace(INLINE_CODE, blank)

export function findLinks(text: string): NoteLink[] {
  if (!text.includes('[[')) return []
  return [...withoutCode(text).matchAll(LINK)]
    .map((match) => ({
      from: match.index,
      to: match.index + match[0].length,
      target: (match[2] ?? '').trim(),
      heading: match[3]?.trim() ?? null,
      alias: match[4]?.trim() ?? null,
      embeds: match[1] === '!',
    }))
    .filter(({ target }) => target !== '')
}

export function retarget(text: string, change: (link: NoteLink) => string | null): string {
  let result = ''
  let read = 0
  for (const link of findLinks(text)) {
    const target = change(link)
    if (target === null) continue
    const start = text.indexOf('[[', link.from) + 2
    const written = /^[^[\]|#\n]*/.exec(text.slice(start))?.[0] ?? ''
    result += text.slice(read, start) + target
    read = start + written.length
  }
  return result + text.slice(read)
}

export function followRewriting(before: string, after: string, text: string): string | null {
  const now = findLinks(after)
  const renamed = new Map(findLinks(before).map(({ target }, at) => [target, now[at]?.target]))
  const follow = (written: string) =>
    retarget(written, ({ target }) => {
      const to = renamed.get(target)
      return to === undefined || to === target ? null : to
    })
  return follow(before) === after ? follow(text) : null
}
