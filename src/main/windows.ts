import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'

const PRELOAD = join(__dirname, '../preload/index.js')

function loadPage(win: BrowserWindow, name: string): void {
  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/${name}.html`)
  } else {
    void win.loadFile(join(__dirname, `../renderer/${name}.html`))
  }
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 960,
    height: 720,
    minWidth: 800,
    minHeight: 560,
    title: '录屏',
    show: false,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })
  win.once('ready-to-show', () => win.show())
  loadPage(win, 'index')
  return win
}

export function createSelectorWindow(display: Electron.Display): BrowserWindow {
  const win = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setBounds(display.bounds)
  loadPage(win, 'selector')
  return win
}

export function createBarWindow(): BrowserWindow {
  const primary = screen.getPrimaryDisplay()
  const width = 360
  const height = 72
  const x = Math.round(primary.workArea.x + (primary.workArea.width - width) / 2)
  const y = Math.round(primary.workArea.y + 24)
  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: true,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setContentProtection(true)
  loadPage(win, 'bar')
  return win
}

export const OVERLAY_BORDER = 3

export type OverlayEdges = { left: boolean; top: boolean; right: boolean; bottom: boolean }

/**
 * 录制中选区描边：只在「屏外还有空位」的边上画线。
 * 贴边/全屏时系统会把窗口夹回屏内，外侧描边会落到选区内被录进去，故那些边不画。
 * bounds 为屏幕 DIP 坐标下的选区矩形。
 */
export function createRegionOverlayWindow(
  bounds: Electron.Rectangle,
  edges: OverlayEdges
): BrowserWindow {
  const b = OVERLAY_BORDER
  const padL = edges.left ? b : 0
  const padT = edges.top ? b : 0
  const padR = edges.right ? b : 0
  const padB = edges.bottom ? b : 0

  const win = new BrowserWindow({
    x: Math.round(bounds.x - padL),
    y: Math.round(bounds.y - padT),
    width: Math.max(Math.round(bounds.width + padL + padR), 16),
    height: Math.max(Math.round(bounds.height + padT + padB), 16),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.setIgnoreMouseEvents(true)
  win.setAlwaysOnTop(true, 'screen-saver')
  // 即便有像素落进采集区，也尽量不入画（旧系统可能仍显示黑边）
  win.setContentProtection(true)

  const html = `<!doctype html>
<html><head><meta charset="utf-8"/><style>
  html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}
  .edge{position:absolute;background:#38bdf8;pointer-events:none;box-shadow:0 0 0 1px rgba(14,165,233,.35)}
  .l{left:0;top:${padT}px;bottom:${padB}px;width:${b}px}
  .r{right:0;top:${padT}px;bottom:${padB}px;width:${b}px}
  .t{top:0;left:${padL}px;right:${padR}px;height:${b}px}
  .b{bottom:0;left:${padL}px;right:${padR}px;height:${b}px}
</style></head><body>
  ${edges.left ? '<div class="edge l"></div>' : ''}
  ${edges.right ? '<div class="edge r"></div>' : ''}
  ${edges.top ? '<div class="edge t"></div>' : ''}
  ${edges.bottom ? '<div class="edge b"></div>' : ''}
</body></html>`

  void win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) win.showInactive()
  })
  return win
}
