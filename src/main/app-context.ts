import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  protocol,
  screen,
  session,
  shell
} from 'electron'
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { displayIdsMatch, normalizeDisplayId } from '@shared/display-id'
import { recordingFileName, rawPathFor } from '@shared/filename'
import { bitrateFor, clampRegion, outputSize, toPhysicalRegion } from '@shared/geometry'
import type {
  DisplayInfo,
  Recording,
  RecordingConfig,
  RecordingState,
  Region,
  Settings
} from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'
import type { ControlAction } from '@shared/ipc'
import { openDatabase } from './db/database'
import { PresetsRepo } from './db/presets-repo'
import { RecordingsRepo } from './db/recordings-repo'
import { SettingsRepo } from './db/settings-repo'
import { cleanupStaleRecordings } from './cleanup'
import { ChunkWriter } from './services/chunk-writer'
import {
  checkFfmpeg,
  remuxForDuration,
  resolveFfmpegPath,
  startExport,
  type ExportJob
} from './services/ffmpeg'
import { handleRecordingRequest } from './services/protocol'
import { RecordingStateMachine, type UserAction } from './services/state-machine'
import {
  createBarWindow,
  createMainWindow,
  createRegionOverlayWindow,
  createSelectorWindow,
  OVERLAY_BORDER,
  type OverlayEdges
} from './windows'

function listDisplayInfo(): DisplayInfo[] {
  return screen.getAllDisplays().map((d) => ({
    id: normalizeDisplayId(d.id),
    bounds: { ...d.bounds },
    scaleFactor: d.scaleFactor,
    isPrimary: d.id === screen.getPrimaryDisplay().id
  }))
}

function findDisplay(displayId: string): Electron.Display {
  const all = screen.getAllDisplays()
  const match = all.find((d) => displayIdsMatch(normalizeDisplayId(d.id), displayId))
  return match ?? screen.getPrimaryDisplay()
}

function defaultRegionForPrimary(): Region {
  const d = screen.getPrimaryDisplay()
  const physW = Math.round(d.bounds.width * d.scaleFactor)
  const physH = Math.round(d.bounds.height * d.scaleFactor)
  const clamped = clampRegion({ x: 0, y: 0, width: physW, height: physH }, physW, physH)
  return {
    displayId: normalizeDisplayId(d.id),
    ...clamped
  }
}

function formatTitle(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `录制 ${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`
}

export class AppContext {
  readonly db = openDatabase(join(app.getPath('userData'), 'screen-recording.db'))
  readonly recordings = new RecordingsRepo(this.db)
  readonly presets = new PresetsRepo(this.db)
  readonly settingsRepo = new SettingsRepo(this.db)
  readonly sm = new RecordingStateMachine()

  mainWindow: BrowserWindow | null = null
  barWindow: BrowserWindow | null = null
  overlayWindow: BrowserWindow | null = null
  selectorWindows: BrowserWindow[] = []

  region: Region = defaultRegionForPrimary()
  currentConfig: RecordingConfig | null = null
  activeRecordingId: string | null = null
  writer: ChunkWriter | null = null
  rawPath: string | null = null
  finalPath: string | null = null
  finalizeTimer: NodeJS.Timeout | null = null
  emergencyClosing = false

  ffmpegPath: string | null = null
  ffmpegAvailable = false
  exportJobs = new Map<string, ExportJob>()

  settings(): Settings {
    const defaults: Settings = {
      ...DEFAULT_SETTINGS,
      recordingsDir: join(app.getPath('userData'), 'recordings')
    }
    return this.settingsRepo.getAll(defaults)
  }

  broadcastState(): void {
    const state = this.sm.state
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('recording:state', { state })
    }
  }

  broadcastRecordingsChanged(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('recordings:changed')
    }
  }

  broadcastRegion(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('region:changed', this.region)
    }
  }

  getState(): RecordingState {
    return this.sm.state
  }

  async init(): Promise<void> {
    this.ffmpegPath = resolveFfmpegPath()
    this.ffmpegAvailable = this.ffmpegPath ? await checkFfmpeg(this.ffmpegPath) : false
    await cleanupStaleRecordings(this.recordings, this.ffmpegAvailable ? this.ffmpegPath : null)

    protocol.handle('recording', (request) => {
      const result = handleRecordingRequest(
        {
          method: request.method,
          url: request.url,
          headers: { get: (name) => request.headers.get(name) }
        },
        {
          getReadyFilePath: (id) => {
            const rec = this.recordings.get(id)
            if (!rec || rec.status !== 'ready') return null
            return existsSync(rec.file_path) ? rec.file_path : null
          }
        }
      )
      return new Response(result.body, { status: result.status, headers: result.headers })
    })

    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media' || permission === 'display-capture')
    })
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
      return permission === 'media' || permission === 'display-capture'
    })

    session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
      try {
        if (!this.barWindow || request.frame !== this.barWindow.webContents.mainFrame) {
          callback(null)
          return
        }
        const cfg = this.currentConfig
        if (!cfg) {
          callback(null)
          return
        }
        if (request.audioRequested !== cfg.captureSystemAudio) {
          callback(null)
          return
        }
        const sources = await desktopCapturer.getSources({ types: ['screen'] })
        const wanted = cfg.region.displayId
        let source =
          sources.find((s) => displayIdsMatch(normalizeDisplayId(s.display_id), wanted)) ?? null
        if (!source && sources.length === 1) source = sources[0]
        if (!source) {
          callback(null)
          return
        }
        if (cfg.captureSystemAudio) callback({ video: source, audio: 'loopback' })
        else callback({ video: source })
      } catch {
        callback(null)
      }
    })

    this.mainWindow = createMainWindow()
    this.mainWindow.on('close', (e) => {
      if (this.sm.state === 'idle' || this.sm.state === 'finalizing') return
      e.preventDefault()
      void this.confirmQuitWhileRecording()
    })

    screen.on('display-metrics-changed', () => this.onDisplayChanged())
    screen.on('display-removed', () => this.onDisplayChanged())

    this.registerShortcuts()
  }

  private onDisplayChanged(): void {
    if (this.sm.state === 'recording' || this.sm.state === 'paused' || this.sm.state === 'countdown') {
      void this.failActive('录制期间显示器配置变化，已停止')
    }
  }

  private async confirmQuitWhileRecording(): Promise<void> {
    const parent = this.barWindow && !this.barWindow.isDestroyed() ? this.barWindow : this.mainWindow
    const { response } = await dialog.showMessageBox(parent!, {
      type: 'question',
      buttons: ['停止录制并退出', '取消'],
      defaultId: 1,
      cancelId: 1,
      message: '正在录制，确定要退出吗？'
    })
    if (response === 0) {
      try {
        this.dispatchControl('stop')
      } catch {
        /* ignore */
      }
      const waitIdle = async () => {
        for (let i = 0; i < 40; i++) {
          if (this.sm.state === 'idle') return
          await new Promise((r) => setTimeout(r, 250))
        }
      }
      await waitIdle()
      app.quit()
    }
  }

  registerShortcuts(): void {
    globalShortcut.unregisterAll()
    const { shortcuts } = this.settings()
    const okStart = globalShortcut.register(shortcuts.startStop, () => {
      if (this.sm.state === 'idle') void this.startRecording().catch(() => undefined)
      else if (this.sm.state === 'countdown') this.dispatchControl('cancel')
      else if (this.sm.state === 'recording' || this.sm.state === 'paused') this.dispatchControl('stop')
    })
    const okPause = globalShortcut.register(shortcuts.pauseResume, () => {
      if (this.sm.state === 'recording') this.dispatchControl('pause')
      else if (this.sm.state === 'paused') this.dispatchControl('resume')
    })
    if (!okStart || !okPause) {
      // 被占用时尽量不崩；设置页保存时会再试
      console.warn('快捷键注册失败，可能被占用')
    }
  }

  listDisplays(): DisplayInfo[] {
    return listDisplayInfo()
  }

  setRegion(region: Region): Region {
    const d = findDisplay(region.displayId)
    const physW = Math.round(d.bounds.width * d.scaleFactor)
    const physH = Math.round(d.bounds.height * d.scaleFactor)
    const clamped = clampRegion(region, physW, physH)
    this.region = { displayId: normalizeDisplayId(d.id), ...clamped }
    this.broadcastRegion()
    return this.region
  }

  openSelector(): void {
    if (this.sm.state !== 'idle') return
    if (this.selectorWindows.length > 0) return
    this.selectorWindows = screen.getAllDisplays().map((d) => {
      const win = createSelectorWindow(d)
      win.on('closed', () => {
        this.selectorWindows = this.selectorWindows.filter((w) => w !== win)
      })
      return win
    })
  }

  commitRegion(payload: {
    displayId: string
    x: number
    y: number
    width: number
    height: number
    dpr: number
  }): Region {
    const d = findDisplay(payload.displayId)
    const physW = Math.round(d.bounds.width * d.scaleFactor)
    const physH = Math.round(d.bounds.height * d.scaleFactor)
    const phys = toPhysicalRegion(payload, physW, physH)
    this.region = { displayId: normalizeDisplayId(d.id), ...phys }
    this.closeSelectors()
    this.broadcastRegion()
    return this.region
  }

  cancelRegion(): void {
    this.closeSelectors()
  }

  private closeSelectors(): void {
    for (const win of this.selectorWindows) {
      if (!win.isDestroyed()) win.destroy()
    }
    this.selectorWindows = []
  }

  buildConfig(): RecordingConfig {
    const s = this.settings()
    const d = findDisplay(this.region.displayId)
    const out = outputSize(this.region.width, this.region.height, s.outputScale)
    const bitrate = bitrateFor(out.width, out.height, s.fps, s.quality)
    return {
      region: { ...this.region },
      displayBounds: { width: d.bounds.width, height: d.bounds.height },
      scaleFactor: d.scaleFactor,
      fps: s.fps,
      quality: s.quality,
      outputScale: s.outputScale,
      outputWidth: out.width,
      outputHeight: out.height,
      bitrate,
      countdownSeconds: s.countdownSeconds,
      captureSystemAudio: s.captureSystemAudio,
      micDeviceId: s.captureMic ? s.micDeviceId : null
    }
  }

  /** 选区物理像素 → 屏幕 DIP 矩形，用于录制描边窗口 */
  private regionDipBounds(region: Region): Electron.Rectangle {
    const d = findDisplay(region.displayId)
    const s = d.scaleFactor || 1
    return {
      x: Math.round(d.bounds.x + region.x / s),
      y: Math.round(d.bounds.y + region.y / s),
      width: Math.round(region.width / s),
      height: Math.round(region.height / s)
    }
  }

  async startRecording(): Promise<void> {
    this.sm.dispatch('start')
    this.broadcastState()
    this.currentConfig = this.buildConfig()
    if (this.mainWindow && !this.mainWindow.isDestroyed()) this.mainWindow.hide()
    this.showRegionOverlay(this.currentConfig.region)
    this.barWindow = createBarWindow()
    this.barWindow.on('close', (e) => {
      if (this.emergencyClosing) return
      if (this.sm.state === 'idle') return
      e.preventDefault()
      try {
        if (this.sm.state === 'countdown') this.dispatchControl('cancel')
        else this.dispatchControl('stop')
      } catch {
        /* ignore */
      }
    })
    this.barWindow.webContents.on('render-process-gone', () => {
      void this.emergencyFinalize('控制条进程异常退出')
    })
  }

  private showRegionOverlay(region: Region): void {
    this.teardownOverlay()
    const d = findDisplay(region.displayId)
    const physW = Math.round(d.bounds.width * d.scaleFactor)
    const physH = Math.round(d.bounds.height * d.scaleFactor)
    // 全屏/几乎全屏：外侧边框会被系统夹回屏幕，右侧等边会进成片，直接不显示
    const nearFull =
      region.x <= 2 &&
      region.y <= 2 &&
      region.width >= physW - 4 &&
      region.height >= physH - 4
    if (nearFull) return

    const dip = this.regionDipBounds(region)
    const margin = OVERLAY_BORDER + 1
    const edges: OverlayEdges = {
      left: dip.x >= d.bounds.x + margin,
      top: dip.y >= d.bounds.y + margin,
      right: dip.x + dip.width <= d.bounds.x + d.bounds.width - margin,
      bottom: dip.y + dip.height <= d.bounds.y + d.bounds.height - margin
    }
    if (!edges.left && !edges.top && !edges.right && !edges.bottom) return

    this.overlayWindow = createRegionOverlayWindow(dip, edges)
  }

  private teardownOverlay(): void {
    if (this.overlayWindow && !this.overlayWindow.isDestroyed()) {
      this.overlayWindow.destroy()
    }
    this.overlayWindow = null
  }

  dispatchControl(action: ControlAction): void {
    const mapped: UserAction = action
    this.sm.dispatch(mapped)
    this.broadcastState()
    if (action === 'cancel') {
      this.teardownBar()
      this.showMain()
      this.currentConfig = null
      return
    }
    if (this.barWindow && !this.barWindow.isDestroyed()) {
      this.barWindow.webContents.send('recording:command', { action })
    }
    if (action === 'stop') this.armFinalizeTimeout()
  }

  private armFinalizeTimeout(): void {
    if (this.finalizeTimer) clearTimeout(this.finalizeTimer)
    this.finalizeTimer = setTimeout(() => {
      void this.emergencyFinalize('停止后超时未完成收尾')
    }, 15_000)
  }

  private clearFinalizeTimeout(): void {
    if (this.finalizeTimer) {
      clearTimeout(this.finalizeTimer)
      this.finalizeTimer = null
    }
  }

  getConfig(): RecordingConfig {
    if (!this.sm.allow('config') || !this.currentConfig) {
      throw new Error(`状态 ${this.sm.state} 下不允许 config-get`)
    }
    return this.currentConfig
  }

  async onStarted(payload: {
    width: number
    height: number
    bitrate: number
    hasSystemAudio: boolean
    hasMicAudio: boolean
  }): Promise<{ id: string }> {
    if (!this.sm.allow('started') || !this.currentConfig) {
      throw new Error(`状态 ${this.sm.state} 下不允许 started`)
    }
    const s = this.settings()
    mkdirSync(s.recordingsDir, { recursive: true })

    let finalPath = join(s.recordingsDir, recordingFileName())
    let raw = rawPathFor(finalPath)
    for (let i = 0; i < 8 && (existsSync(raw) || existsSync(finalPath)); i++) {
      finalPath = join(s.recordingsDir, recordingFileName())
      raw = rawPathFor(finalPath)
    }
    const writer = new ChunkWriter(raw)

    const cfg = this.currentConfig
    const rec = this.recordings.create({
      title: formatTitle(),
      file_path: finalPath,
      width: payload.width,
      height: payload.height,
      fps: cfg.fps,
      bitrate: payload.bitrate,
      has_system_audio: payload.hasSystemAudio,
      has_mic_audio: payload.hasMicAudio,
      display_id: cfg.region.displayId,
      region_x: cfg.region.x,
      region_y: cfg.region.y,
      region_width: cfg.region.width,
      region_height: cfg.region.height
    })

    this.activeRecordingId = rec.id
    this.writer = writer
    this.rawPath = raw
    this.finalPath = finalPath
    this.sm.onStarted()
    this.broadcastState()
    this.broadcastRecordingsChanged()
    return { id: rec.id }
  }

  async onChunk(buffer: ArrayBuffer): Promise<{ bytes: number }> {
    if (!this.sm.allow('chunk') || !this.writer) {
      throw new Error(`状态 ${this.sm.state} 下不允许 chunk`)
    }
    const bytes = await this.writer.append(Buffer.from(buffer))
    return { bytes }
  }

  async onFinalize(payload: { durationMs: number; frames: number }): Promise<Recording> {
    if (!this.sm.allow('finalize')) throw new Error(`状态 ${this.sm.state} 下不允许 finalize`)
    this.clearFinalizeTimeout()
    const id = this.activeRecordingId
    if (!id || !this.writer || !this.rawPath || !this.finalPath || !this.currentConfig) {
      throw new Error('没有进行中的录制')
    }

    try {
      await this.writer.end()
    } catch {
      /* 已写内容尽量保留 */
    }

    let errorMessage: string | null = null
    const raw = this.rawPath
    const finalPath = this.finalPath

    if (this.ffmpegAvailable && this.ffmpegPath) {
      const { ok, durationMs } = await remuxForDuration(this.ffmpegPath, raw, finalPath)
      if (ok) {
        try {
          rmSync(raw, { force: true })
        } catch {
          /* ignore */
        }
        if (durationMs != null && payload.durationMs <= 0) payload.durationMs = durationMs
      } else {
        try {
          renameSync(raw, finalPath)
        } catch {
          /* ignore */
        }
        errorMessage = '时长信息缺失，无法拖动进度'
      }
    } else {
      try {
        renameSync(raw, finalPath)
      } catch {
        /* ignore */
      }
      errorMessage = '时长信息缺失，无法拖动进度'
    }

    const size = existsSync(finalPath) ? statSync(finalPath).size : 0
    const actualFps =
      payload.durationMs > 0 ? Math.round((payload.frames / (payload.durationMs / 1000)) * 100) / 100 : null
    const rec = this.recordings.markReady(id, {
      file_size: size,
      duration_ms: payload.durationMs,
      actual_fps: actualFps,
      error_message: errorMessage
    })

    this.resetSession()
    this.sm.onFinalize()
    this.broadcastState()
    this.teardownBar()
    this.showMain()
    this.broadcastRecordingsChanged()
    return rec
  }

  async onFail(message: string): Promise<void> {
    if (!this.sm.allow('fail')) throw new Error(`状态 ${this.sm.state} 下不允许 fail`)
    this.clearFinalizeTimeout()
    const id = this.activeRecordingId
    if (this.writer) {
      try {
        await this.writer.end()
      } catch {
        /* ignore */
      }
    }
    if (id) {
      try {
        this.recordings.delete(id)
      } catch {
        /* ignore */
      }
      if (this.rawPath) {
        try {
          rmSync(this.rawPath, { force: true })
        } catch {
          /* ignore */
        }
      }
      if (this.finalPath) {
        try {
          rmSync(this.finalPath, { force: true })
        } catch {
          /* ignore */
        }
      }
    }
    this.resetSession()
    this.sm.onFail()
    this.broadcastState()
    this.teardownBar()
    this.showMain()
    this.broadcastRecordingsChanged()
    if (message) console.warn('recording fail:', message)
  }

  private async failActive(message: string): Promise<void> {
    try {
      if (this.sm.state === 'countdown') {
        this.dispatchControl('cancel')
        return
      }
      if (this.sm.allow('fail') && this.activeRecordingId) {
        // 尽量保留已写内容：走紧急收尾而不是删记录
        await this.emergencyFinalize(message)
        return
      }
    } catch {
      /* ignore */
    }
  }

  private async emergencyFinalize(message: string): Promise<void> {
    this.clearFinalizeTimeout()
    if (!this.activeRecordingId || !this.rawPath || !this.finalPath) {
      try {
        this.sm.onFail()
      } catch {
        /* ignore */
      }
      this.resetSession()
      this.teardownBar()
      this.showMain()
      this.broadcastState()
      return
    }
    const id = this.activeRecordingId
    if (this.writer) {
      try {
        await this.writer.end()
      } catch {
        /* ignore */
      }
    }
    const raw = this.rawPath
    const finalPath = this.finalPath
    let errorMessage = message
    if (this.ffmpegAvailable && this.ffmpegPath && existsSync(raw)) {
      const { ok } = await remuxForDuration(this.ffmpegPath, raw, finalPath)
      if (ok) {
        try {
          rmSync(raw, { force: true })
        } catch {
          /* ignore */
        }
      } else {
        try {
          renameSync(raw, finalPath)
        } catch {
          /* ignore */
        }
        errorMessage = `${message}；时长信息缺失，无法拖动进度`
      }
    } else if (existsSync(raw)) {
      try {
        renameSync(raw, finalPath)
      } catch {
        /* ignore */
      }
      errorMessage = `${message}；时长信息缺失，无法拖动进度`
    }
    const size = existsSync(finalPath) ? statSync(finalPath).size : 0
    this.recordings.markReady(id, {
      file_size: size,
      duration_ms: 0,
      error_message: errorMessage
    })
    this.resetSession()
    try {
      this.sm.onFinalize()
    } catch {
      try {
        this.sm.onFail()
      } catch {
        /* ignore */
      }
    }
    this.broadcastState()
    this.teardownBar()
    this.showMain()
    this.broadcastRecordingsChanged()
  }

  private resetSession(): void {
    this.activeRecordingId = null
    this.writer = null
    this.rawPath = null
    this.finalPath = null
    this.currentConfig = null
  }

  private teardownBar(): void {
    this.emergencyClosing = true
    this.teardownOverlay()
    if (this.barWindow && !this.barWindow.isDestroyed()) {
      this.barWindow.destroy()
    }
    this.barWindow = null
    this.emergencyClosing = false
  }

  private showMain(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.show()
      this.mainWindow.focus()
    }
  }

  async deleteRecording(id: string): Promise<{ warning?: string }> {
    if (this.exportJobs.has(id)) throw new Error('导出中，无法删除')
    const rec = this.recordings.get(id)
    if (!rec) return {}
    // raw 在 remux 成功后会被删掉，不存在是正常的；只对「存在但删不掉」报错
    const failed: string[] = []
    const primaryMissing = !existsSync(rec.file_path)
    for (const p of [rec.file_path, rawPathFor(rec.file_path), rec.mp4_path].filter(Boolean) as string[]) {
      if (!existsSync(p)) continue
      try {
        rmSync(p, { force: true })
      } catch {
        failed.push(p)
      }
    }
    this.recordings.delete(id)
    this.broadcastRecordingsChanged()
    if (failed.length > 0) {
      throw new Error(`无法删除文件：${failed.join(', ')}`)
    }
    if (primaryMissing) {
      return { warning: '记录已删除，但视频文件此前已不存在' }
    }
    return {}
  }

  revealRecording(id: string): void {
    const rec = this.recordings.get(id)
    if (!rec) throw new Error('记录不存在')
    if (!existsSync(rec.file_path)) throw new Error('文件不存在')
    shell.showItemInFolder(rec.file_path)
  }

  async startExport(id: string): Promise<{ path: string } | null> {
    if (this.exportJobs.has(id)) throw new Error('该记录正在导出')
    if (!this.ffmpegAvailable || !this.ffmpegPath) throw new Error('ffmpeg 不可用，无法导出')
    const rec = this.recordings.get(id)
    if (!rec || rec.status !== 'ready') throw new Error('记录不可导出')
    if (!existsSync(rec.file_path)) throw new Error('文件不存在')

    const result = await dialog.showSaveDialog(this.mainWindow!, {
      title: '导出 MP4',
      defaultPath: rec.title.replace(/[\\/:*?"<>|]/g, '_') + '.mp4',
      filters: [{ name: 'MP4', extensions: ['mp4'] }]
    })
    if (result.canceled || !result.filePath) return null

    const out = result.filePath
    const hasAudio = !!(rec.has_system_audio || rec.has_mic_audio)
    const job = startExport(this.ffmpegPath, rec.file_path, out, hasAudio, rec.duration_ms, (percent) => {
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('export:progress', { id, percent })
      }
    })
    this.exportJobs.set(id, job)
    job.promise
      .then(() => {
        this.recordings.setMp4Path(id, out)
        this.exportJobs.delete(id)
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('export:done', { id, path: out })
        }
        this.broadcastRecordingsChanged()
      })
      .catch((err: Error) => {
        this.exportJobs.delete(id)
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('export:done', { id, error: err.message })
        }
      })
    return { path: out }
  }

  cancelExport(id: string): void {
    const job = this.exportJobs.get(id)
    if (job) job.cancel()
  }

  setSettings(patch: Partial<Settings>): Settings {
    this.settingsRepo.set(patch)
    if (patch.shortcuts) {
      try {
        this.registerShortcuts()
      } catch {
        /* ignore */
      }
    }
    return this.settings()
  }

  async pickDirectory(): Promise<string | null> {
    const r = await dialog.showOpenDialog(this.mainWindow!, {
      properties: ['openDirectory', 'createDirectory']
    })
    if (r.canceled || !r.filePaths[0]) return null
    return r.filePaths[0]
  }

  focusForSecondInstance(): void {
    if (this.sm.state !== 'idle') {
      if (this.barWindow && !this.barWindow.isDestroyed()) {
        this.barWindow.focus()
      }
      return
    }
    if (this.mainWindow && !this.mainWindow.isDestroyed() && this.mainWindow.isVisible()) {
      this.mainWindow.focus()
    }
  }

  dispose(): void {
    globalShortcut.unregisterAll()
    this.clearFinalizeTimeout()
    this.closeSelectors()
    this.teardownBar()
  }
}
