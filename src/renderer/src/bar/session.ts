import type { ControlAction } from '@shared/ipc'
import type { RecordingConfig, RecordingState } from '@shared/types'
import { mixAudio, type MixedAudio } from './audio'
import {
  acquireScreenStream,
  describeDisplayMediaError,
  startCropSession,
  type CropSession
} from './capture'

const BACKPRESSURE_BYTES = 64 * 1024 * 1024

export type SessionStatus = 'idle' | 'countdown' | 'starting' | 'recording' | 'paused' | 'stopping' | 'failed'

export interface SessionCallbacks {
  onStatus: (status: SessionStatus) => void
  onCountdown: (secondsLeft: number) => void
  onElapsed: (ms: number) => void
  onWarning: (message: string) => void
  onError: (message: string) => void
}

function pickMimeType(): string {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus']
  for (const t of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) return t
  }
  return 'video/webm'
}

export class RecordingSession {
  private config: RecordingConfig | null = null
  private crop: CropSession | null = null
  private audio: MixedAudio | null = null
  private recorder: MediaRecorder | null = null
  private chunkChain: Promise<void> = Promise.resolve()
  private pendingBytes = 0
  private status: SessionStatus = 'idle'
  private elapsedMs = 0
  private segmentStartedAt: number | null = null
  private elapsedTimer: number | null = null
  private unsubCommand: (() => void) | null = null
  private unsubState: (() => void) | null = null
  private mainState: RecordingState = 'countdown'
  private stopped = false

  constructor(private readonly cb: SessionCallbacks) {}

  async start(): Promise<void> {
    try {
      this.config = await window.api.getRecordingConfig()
      this.setStatus('countdown')
      this.unsubCommand = window.api.onRecordingCommand((action) => {
        void this.handleCommand(action)
      })
      this.unsubState = window.api.onRecordingState((state) => {
        this.mainState = state
      })

      const seconds = this.config.countdownSeconds
      const waitMs = seconds === 0 ? 100 : seconds * 1000
      const started = performance.now()
      if (seconds > 0) {
        for (let left = seconds; left > 0; left--) {
          this.cb.onCountdown(left)
          await sleep(1000)
          if (this.stopped) return
        }
      } else {
        this.cb.onCountdown(0)
      }
      const remain = waitMs - (performance.now() - started)
      if (remain > 0) await sleep(remain)
      if (this.stopped) return

      this.cb.onCountdown(0)
      window.focus()
      await this.beginCapture()
    } catch (err) {
      const msg = err instanceof Error ? err.message : '启动录制失败'
      await this.fail(msg)
    }
  }

  private async beginCapture(): Promise<void> {
    if (!this.config || this.stopped) return
    this.setStatus('starting')
    const config = this.config

    let screenStream: MediaStream
    try {
      screenStream = await acquireScreenStream(config)
    } catch (err) {
      await this.fail(describeDisplayMediaError(err))
      return
    }

    try {
      this.crop = await startCropSession(config, screenStream)
      this.audio = await mixAudio({
        screenStream,
        wantSystemAudio: config.captureSystemAudio,
        micDeviceId: config.micDeviceId
      })
      for (const w of this.audio.warnings) this.cb.onWarning(w)

      await this.crop.waitFirstFrame()
      if (this.stopped) {
        this.cleanupLocal()
        return
      }

      const mimeType = pickMimeType()
      const tracks: MediaStreamTrack[] = [...this.crop.canvasStream.getVideoTracks()]
      for (const t of this.audio.stream.getAudioTracks()) tracks.push(t)
      const recordStream = new MediaStream(tracks)

      const recorderOpts: MediaRecorderOptions = {
        mimeType,
        videoBitsPerSecond: config.bitrate
      }
      if (this.audio.hasSystemAudio || this.audio.hasMicAudio) {
        recorderOpts.audioBitsPerSecond = 128_000
      }
      this.recorder = new MediaRecorder(recordStream, recorderOpts)

      this.recorder.ondataavailable = (ev) => {
        if (!ev.data || ev.data.size === 0) return
        const blob = ev.data
        this.chunkChain = this.chunkChain.then(() => this.sendChunk(blob))
      }

      await window.api.recordingStarted({
        width: config.outputWidth,
        height: config.outputHeight,
        bitrate: config.bitrate,
        hasSystemAudio: this.audio.hasSystemAudio,
        hasMicAudio: this.audio.hasMicAudio
      })

      try {
        this.recorder.start(1000)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'MediaRecorder 启动失败'
        await this.fail(msg)
        return
      }

      this.setStatus('recording')
      this.startElapsedClock()
    } catch (err) {
      const msg = err instanceof Error ? err.message : '采集初始化失败'
      await this.fail(msg)
    }
  }

  private async sendChunk(blob: Blob): Promise<void> {
    const buf = await blob.arrayBuffer()
    this.pendingBytes += buf.byteLength
    if (this.pendingBytes > BACKPRESSURE_BYTES && this.mainState === 'recording') {
      this.cb.onWarning('磁盘写入过慢')
      try {
        await window.api.controlRecording('pause')
      } catch {
        /* 主进程可能已在 paused */
      }
      if (this.recorder?.state === 'recording') this.recorder.pause()
      this.pauseElapsedClock()
      this.setStatus('paused')
    }
    try {
      await window.api.recordingChunk(buf)
    } catch (err) {
      const msg = err instanceof Error ? err.message : '分片写入失败'
      await this.fail(msg)
    } finally {
      this.pendingBytes -= buf.byteLength
    }
  }

  private async handleCommand(action: ControlAction): Promise<void> {
    if (action === 'cancel') {
      this.stopped = true
      this.cleanupLocal()
      this.setStatus('idle')
      return
    }
    if (action === 'pause') {
      if (this.recorder?.state === 'recording') this.recorder.pause()
      this.pauseElapsedClock()
      this.setStatus('paused')
      return
    }
    if (action === 'resume') {
      if (this.recorder?.state === 'paused') this.recorder.resume()
      this.startElapsedClock()
      this.setStatus('recording')
      return
    }
    if (action === 'stop') {
      await this.stopAndFinalize()
    }
  }

  /** 控制条按钮：转交主进程，由 command 事件驱动实际 pause/resume/stop */
  async requestControl(action: ControlAction): Promise<void> {
    if (action === 'cancel') {
      this.stopped = true
      this.cleanupLocal()
      try {
        await window.api.controlRecording('cancel')
      } catch {
        /* 主进程可能已关闭窗口 */
      }
      return
    }
    await window.api.controlRecording(action)
  }

  private async stopAndFinalize(): Promise<void> {
    if (this.status === 'stopping' || this.status === 'failed') return
    this.setStatus('stopping')
    this.pauseElapsedClock()

    const recorder = this.recorder
    if (recorder && recorder.state !== 'inactive') {
      const stopped = new Promise<void>((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true })
      })
      try {
        recorder.stop()
      } catch {
        /* ignore */
      }
      await stopped
    }

    await this.chunkChain

    const durationMs = Math.round(this.elapsedMs)
    const frames = this.crop?.getFrameCount() ?? 0
    this.cleanupLocal()

    try {
      await window.api.recordingFinalize({ durationMs, frames })
      this.setStatus('idle')
    } catch (err) {
      const msg = err instanceof Error ? err.message : '收尾失败'
      this.cb.onError(msg)
      this.setStatus('failed')
    }
  }

  private async fail(message: string): Promise<void> {
    this.stopped = true
    this.pauseElapsedClock()
    this.cleanupLocal()
    this.cb.onError(message)
    this.setStatus('failed')
    try {
      await window.api.recordingFail({ message })
    } catch {
      /* ignore */
    }
  }

  private cleanupLocal(): void {
    try {
      if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop()
    } catch {
      /* ignore */
    }
    this.recorder = null
    this.crop?.stop()
    this.crop = null
    this.audio?.stop()
    this.audio = null
    this.unsubCommand?.()
    this.unsubCommand = null
    this.unsubState?.()
    this.unsubState = null
  }

  private setStatus(status: SessionStatus): void {
    this.status = status
    this.cb.onStatus(status)
  }

  private startElapsedClock(): void {
    this.segmentStartedAt = performance.now()
    if (this.elapsedTimer != null) return
    this.elapsedTimer = window.setInterval(() => {
      this.cb.onElapsed(this.currentElapsed())
    }, 200)
  }

  private pauseElapsedClock(): void {
    if (this.segmentStartedAt != null) {
      this.elapsedMs += performance.now() - this.segmentStartedAt
      this.segmentStartedAt = null
    }
    if (this.elapsedTimer != null) {
      window.clearInterval(this.elapsedTimer)
      this.elapsedTimer = null
    }
    this.cb.onElapsed(this.elapsedMs)
  }

  private currentElapsed(): number {
    if (this.segmentStartedAt == null) return this.elapsedMs
    return this.elapsedMs + (performance.now() - this.segmentStartedAt)
  }

  dispose(): void {
    this.stopped = true
    this.pauseElapsedClock()
    this.cleanupLocal()
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
