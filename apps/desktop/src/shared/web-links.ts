const TO_THE_BROWSER = new Set(['http:', 'https:', 'mailto:'])

export const opensInBrowser = (url: string) =>
  URL.canParse(url) && TO_THE_BROWSER.has(new URL(url).protocol)

const HAS_SCHEME = /^[a-z][a-z\d+.-]*:(?!\d)/i
const IS_MAILBOX = /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/
const ENDS_A_LINK = /[\s()<>\\]/g

const escaped = (character: string) =>
  /[()]/.test(character)
    ? `%${character.charCodeAt(0).toString(16)}`
    : encodeURIComponent(character)

export function webAddress(typed: string): string | null {
  const wanted = typed.trim()
  const whole = () => {
    if (HAS_SCHEME.test(wanted)) return wanted
    return IS_MAILBOX.test(wanted) ? `mailto:${wanted}` : `https://${wanted}`
  }
  const address = whole()
  if (!opensInBrowser(address)) return null
  const { protocol, hostname } = new URL(address)
  const isPlace = protocol === 'mailto:' || HAS_SCHEME.test(wanted) || /.\../.test(hostname)
  return isPlace ? address.replace(ENDS_A_LINK, escaped) : null
}
