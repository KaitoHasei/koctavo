const { app } = require('electron')

app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

app.on('browser-window-created', (_event, window) => {
  window.setOpacity(0)
  window.setIgnoreMouseEvents(true)
  window.setSkipTaskbar(true)
  window.show = () => {
    window.showInactive()
  }
})
