export interface Region {
  displayId: string
  x: number
  y: number
  width: number
  height: number
}

export interface DisplayInfo {
  id: string
  bounds: { x: number; y: number; width: number; height: number }
  scaleFactor: number
  isPrimary: boolean
}

export type RecordingStatus = 'recording' | 'ready' | 'failed'

export interface Recording {
  id: string
  title: string
  file_path: string
  file_size: number
  mp4_path: string | null
  duration_ms: number
  width: number
  height: number
  fps: number
  actual_fps: number | null
  bitrate: number
  has_system_audio: 0 | 1
  has_mic_audio: 0 | 1
  display_id: string
  region_x: number
  region_y: number
  region_width: number
  region_height: number
  status: RecordingStatus
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface RegionPreset {
  id: string
  name: string
  display_id: string
  x: number
  y: number
  width: number
  height: number
  created_at: string
}

export type RecordingState = 'idle' | 'countdown' | 'recording' | 'paused' | 'finalizing'

export type Quality = 'low' | 'medium' | 'high'

export interface RecordingConfig {
  region: Region
  displayBounds: { width: number; height: number }
  scaleFactor: number
  fps: 30 | 60
  quality: Quality
  outputScale: number
  outputWidth: number
  outputHeight: number
  bitrate: number
  countdownSeconds: 0 | 3 | 5
  captureSystemAudio: boolean
  micDeviceId: string | null
}

export interface Settings {
  recordingsDir: string
  fps: 30 | 60
  quality: Quality
  outputScale: 1 | 0.75 | 0.5
  countdownSeconds: 0 | 3 | 5
  captureSystemAudio: boolean
  captureMic: boolean
  micDeviceId: string | null
  shortcuts: { startStop: string; pauseResume: string }
}

export const DEFAULT_SETTINGS: Omit<Settings, 'recordingsDir'> = {
  fps: 30,
  quality: 'medium',
  outputScale: 1,
  countdownSeconds: 3,
  captureSystemAudio: true,
  captureMic: false,
  micDeviceId: null,
  shortcuts: { startStop: 'CommandOrControl+Shift+R', pauseResume: 'CommandOrControl+Shift+P' }
}
