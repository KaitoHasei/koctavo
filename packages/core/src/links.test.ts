import { describe, expect, it } from 'vitest'

import { findLinks, isLinkable, retarget, followRewriting } from './links.ts'

const targets = (text: string) => findLinks(text).map(({ target }) => target)

describe('findLinks', () => {
  it('reads the target, the heading, the words shown, and where the link stands', () => {
    const text = 'xem [[Kế hoạch#Tuần 1|kế hoạch tuần]] nhé'
    const [link] = findLinks(text)
    expect(link).toEqual({
      from: 4,
      to: 37,
      target: 'Kế hoạch',
      heading: 'Tuần 1',
      alias: 'kế hoạch tuần',
      embeds: false,
    })
    expect(text.slice(4, 37)).toBe('[[Kế hoạch#Tuần 1|kế hoạch tuần]]')
  })

  it('tells an embedded file from a link', () => {
    expect(findLinks('![[a.png]] [[b]]').map(({ embeds }) => embeds)).toEqual([true, false])
  })

  it('leaves out what names no note, or is not closed on its line', () => {
    expect(targets('[[]] [[ ]] [[#heading]] [[open\n]] [a](b)')).toEqual([])
  })

  it.each([
    ['a fence', '```\n[[no]]\n```\n[[yes]]'],
    ['a longer fence holding a shorter one', '````\n```\n[[no]]\n````\n[[yes]]'],
    ['a fence holding a line that would open one', '```\n```js\n[[no]]\n```\n[[yes]]'],
    ['a fence of tildes', '~~~js\n[[no]]\n~~~\n[[yes]]'],
    ['inline code', '`[[no]]` [[yes]]'],
    ['inline code of two marks', '``a ` [[no]]`` [[yes]]'],
  ])('does not read code: %s', (_, text) => {
    expect(targets(text)).toEqual(['yes'])
    expect(targets(text.replaceAll('\n', '\r\n'))).toEqual(['yes'])
  })

  it.each(['\n', '\r\n'])('takes a fence nobody closed to the end of the note: %j', (ending) => {
    expect(targets(['[[yes]]', '```', '[[no]]'].join(ending))).toEqual(['yes'])
  })

  it.each(['\n', '\r\n'])('does not let a lone mark hide the rest of the note: %j', (ending) => {
    expect(targets(['a ` b', '', '[[yes]]', '', 'c ` d'].join(ending))).toEqual(['yes'])
  })
})

it('knows the titles a link cannot hold', () => {
  expect(['Kế hoạch', 'a & b (c)'].every(isLinkable)).toBe(true)
  expect(['C# notes', 'a|b', '[x]', 'a]'].some(isLinkable)).toBe(false)
})

describe('retarget', () => {
  it('changes only the target, and keeps every other character', () => {
    const text = '# A\r\n[[Old]] ![[Old#H|x]] [[ Other ]] `[[Old]]`\r\n'
    expect(retarget(text, ({ target }) => (target === 'Old' ? 'New' : null))).toBe(
      '# A\r\n[[New]] ![[New#H|x]] [[ Other ]] `[[Old]]`\r\n',
    )
  })
})

describe('a rewriting of links followed by words typed meanwhile', () => {
  it('changes the same links in them, and nothing else', () => {
    expect(
      followRewriting('see [[a]] [[b]]', 'see [[z]] [[b]]', 'see [[a|A]] [[b]] more [[a]]'),
    ).toBe('see [[z|A]] [[b]] more [[z]]')
  })

  it('is refused when anything but links changed', () => {
    expect(followRewriting('see [[a]]', 'saw [[z]]', 'see [[a]] more')).toBeNull()
    expect(followRewriting('one', 'two', 'one more')).toBeNull()
  })
})
