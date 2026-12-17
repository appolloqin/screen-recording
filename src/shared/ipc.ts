import type {
  DisplayInfo,
  Recording,
  RecordingConfig,
  RecordingState,
  Region,
  RegionPreset,
  Settings
} from './types'

export type ControlAction = 'pause' | 'resume' | 'stop' | 'cancel'

export interface AppInfo {
  version: string
  ffmpegAvailable: boolean
}

export interface StartedPayload {
  width: number
  height: number
  bitrate: number
  hasSystemAudio: boolean
  hasMicAudio: boolean
}

export interface FinalizePayload {
  durationMs: number
  frames: number
}

export interface FailPayload {
  message: string
}

export interface ExportProgressPayload {
  id: string
  percent: number
}

export interface ExportDonePayload {
  id: string
  path?: string
  error?: string
}

export interface RegionCommitPayload {
  displayId: string
  x: number
  y: number
  width: number
  height: number
  dpr: number
}

export interface CreatePresetPayload {
  name: string
  display_id: string
  x: number
  y: number
  width: number
  height: number
}

/** 渲染进程通过 preload 暴露的类型化 API */
export interface ScreenRecordingApi {
  getAppInfo(): Promise<AppInfo>
  listDisplays(): Promise<DisplayInfo[]>
  getRegion(): Promise<Region>
  setRegion(region: Region): Promise<Region>
  openSelector(): Promise<void>
  commitRegion(payload: RegionCommitPayload): Promise<Region>
  cancelRegion(): Promise<void>
  getRecordingState(): Promise<RecordingState>
  startRecording(): Promise<void>
  controlRecording(action: ControlAction): Promise<void>
  getRecordingConfig(): Promise<RecordingConfig>
  recordingStarted(payload: StartedPayload): Promise<{ id: string }>
  recordingChunk(chunk: ArrayBuffer): Promise<{ bytes: number }>
  recordingFinalize(payload: FinalizePayload): Promise<Recording>
  recordingFail(payload: FailPayload): Promise<void>
  listRecordings(): Promise<Recording[]>
  renameRecording(id: string, title: string): Promise<Recording>
  deleteRecording(id: string): Promise<{ warning?: string }>
  revealRecording(id: string): Promise<void>
  startExport(id: string): Promise<{ path: string } | null>
  cancelExport(id: string): Promise<void>
  listPresets(): Promise<RegionPreset[]>
  createPreset(payload: CreatePresetPayload): Promise<RegionPreset>
  renamePreset(id: string, name: string): Promise<RegionPreset>
  deletePreset(id: string): Promise<void>
  getSettings(): Promise<Settings>
  setSettings(patch: Partial<Settings>): Promise<Settings>
  pickDirectory(): Promise<string | null>
  onRecordingState(cb: (state: RecordingState) => void): () => void
  onRecordingCommand(cb: (action: ControlAction) => void): () => void
  onRecordingsChanged(cb: () => void): () => void
  onRegionChanged(cb: (region: Region) => void): () => void
  onExportProgress(cb: (payload: ExportProgressPayload) => void): () => void
  onExportDone(cb: (payload: ExportDonePayload) => void): () => void
}

declare global {
  interface Window {
    api: ScreenRecordingApi
  }
}
