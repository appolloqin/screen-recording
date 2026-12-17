/// <reference types="vite/client" />

import type { ScreenRecordingApi } from '../../shared/ipc'

declare global {
  interface Window {
    api: ScreenRecordingApi
  }

  interface VideoFrameCallbackMetadata {
    presentationTime: number
    expectedDisplayTime: number
    width: number
    height: number
    mediaTime: number
    presentedFrames: number
    processingDuration?: number
  }

  interface HTMLVideoElement {
    requestVideoFrameCallback(
      callback: (now: DOMHighResTimeStamp, metadata: VideoFrameCallbackMetadata) => void
    ): number
    cancelVideoFrameCallback(handle: number): void
  }

  interface CanvasCaptureMediaStreamTrack extends MediaStreamTrack {
    requestFrame(): void
  }
}

export {}
