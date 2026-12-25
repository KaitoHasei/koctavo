interface Frame {
  readonly url: string
}

export const mayAsk = (asking: Frame | null, main: Frame, origin: string) =>
  asking === main && asking.url.startsWith(`${origin}/`)
