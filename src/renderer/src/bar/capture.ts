import { sourceRect } from '@shared/geometry'
import type { RecordingConfig } from '@shared/types'

export interface CropSession {
  screenStream: MediaStream
  video: HTMLVideoElement
  canvas: HTMLCanvasElement
  canvasStream: MediaStream
  sx: number
  sy: number
  sw: number
  sh: number
  stop: () => void
  /** 等待首帧绘制成功 */
  waitFirstFrame: () => Promise<void>
  getFrameCount: () => number
}

/** 路径 A：getDisplayMedia + 主进程 setDisplayMediaRequestHandler */
export async function acquireScreenStream(config: RecordingConfig): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: config.fps },
    audio: config.captureSystemAudio
  })
}

function createOffscreenVideo(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0;'
  document.body.appendChild(video)
  return video
}

function waitMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= 1 && video.videoWidth > 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const onMeta = () => {
      cleanup()
      resolve()
    }
    const onErr = () => {
      cleanup()
      reject(new Error('视频元数据加载失败'))
    }
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onMeta)
      video.removeEventListener('error', onErr)
    }
    video.addEventListener('loadedmetadata', onMeta)
    video.addEventListener('error', onErr)
  })
}

function computeSourceScale(config: RecordingConfig, videoWidth: number): number {
  const denom = config.displayBounds.width * config.scaleFactor
  if (denom <= 0) return 1
  let k = videoWidth / denom
  if (Math.abs(k - 1) <= 0.01) k = 1
  return k
}

export async function startCropSession(config: RecordingConfig, screenStream: MediaStream): Promise<CropSession> {
  const video = createOffscreenVideo(screenStream)
  await video.play()
  await waitMetadata(video)

  const k = computeSourceScale(config, video.videoWidth)
  const { sx, sy, sw, sh } = sourceRect(
    config.region,
    k,
    video.videoWidth,
    video.videoHeight
  )

  const canvas = document.createElement('canvas')
  canvas.width = config.outputWidth
  canvas.height = config.outputHeight
  canvas.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;'
  document.body.appendChild(canvas)
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('无法创建 Canvas 上下文')

  const canvasStream = canvas.captureStream(0)
  const track = canvasStream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack

  const frameInterval = 1000 / config.fps
  let lastDraw = 0
  let frames = 0
  let stopped = false
  let rvfcHandle = 0
  let firstFrameResolve: (() => void) | null = null
  let firstFrameDone = false
  const firstFramePromise = new Promise<void>((resolve) => {
    firstFrameResolve = resolve
  })

  const draw = (force = false) => {
    if (stopped) return
    const now = performance.now()
    if (!force && now - lastDraw < frameInterval) return
    lastDraw = now
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    track.requestFrame()
    frames += 1
    if (!firstFrameDone) {
      firstFrameDone = true
      firstFrameResolve?.()
    }
  }

  const onFrame = (_now: number, _meta: unknown) => {
    if (stopped) return
    draw(false)
    rvfcHandle = video.requestVideoFrameCallback(onFrame)
  }

  rvfcHandle = video.requestVideoFrameCallback(onFrame)

  const forceTimer = window.setTimeout(() => {
    if (!firstFrameDone && !stopped) draw(true)
  }, 500)

  const stop = () => {
    if (stopped) return
    stopped = true
    window.clearTimeout(forceTimer)
    try {
      video.cancelVideoFrameCallback(rvfcHandle)
    } catch {
      /* ignore */
    }
    for (const t of screenStream.getTracks()) t.stop()
    for (const t of canvasStream.getTracks()) t.stop()
    video.srcObject = null
    video.remove()
    canvas.remove()
  }

  return {
    screenStream,
    video,
    canvas,
    canvasStream,
    sx,
    sy,
    sw,
    sh,
    stop,
    waitFirstFrame: () => firstFramePromise,
    getFrameCount: () => frames
  }
}

export function describeDisplayMediaError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : err instanceof Error ? err.name : ''
  if (name === 'AbortError') return '无法获取屏幕画面（可能被拒绝或屏幕不可用）'
  if (name === 'InvalidStateError') return '窗口未激活，无法开始采集，请重试'
  if (name === 'NotAllowedError') return '未授予屏幕录制权限'
  if (err instanceof Error && err.message) return err.message
  return '获取屏幕流失败'
}
