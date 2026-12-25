interface Closable {
  readonly on: (event: 'close', listener: (event: { preventDefault: () => void }) => void) => void
  readonly destroy: () => void
}

interface Closing {
  readonly canAnswer: () => boolean
  readonly askToSave: () => Promise<boolean>
  readonly settled: () => Promise<unknown>
  readonly closed: () => void
  readonly stayed: () => void
}

export function closeOnceSaved(window: Closable, closing: Closing): void {
  let isAsking = false
  window.on('close', (event) => {
    if (!closing.canAnswer()) return
    event.preventDefault()
    if (isAsking) return
    isAsking = true
    void closing
      .askToSave()
      .catch(() => false)
      .then(async (isSaved) => {
        isAsking = false
        if (!isSaved) {
          closing.stayed()
          return
        }
        await closing.settled()
        window.destroy()
        closing.closed()
      })
  })
}
