import { app, protocol } from 'electron'
import { AppContext } from './app-context'
import { registerIpc } from './ipc'

// 必须在 app ready 之前注册特权协议
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'recording',
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true }
  }
])

// 独占全屏游戏时避免控制条被判定遮挡而停帧（须在 ready 前）
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  let ctx: AppContext | null = null

  app.on('second-instance', () => {
    ctx?.focusForSecondInstance()
  })

  app.whenReady().then(async () => {
    ctx = new AppContext()
    registerIpc(ctx)
    await ctx.init()
  })

  app.on('will-quit', () => {
    ctx?.dispose()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
