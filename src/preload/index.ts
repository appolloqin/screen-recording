import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  ControlAction,
  ExportDonePayload,
  ExportProgressPayload,
  ScreenRecordingApi
} from '../shared/ipc'
import type { Region, Settings } from '../shared/types'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: ScreenRecordingApi = {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  listDisplays: () => ipcRenderer.invoke('displays:list'),
  getRegion: () => ipcRenderer.invoke('region:get'),
  setRegion: (region) => ipcRenderer.invoke('region:set', region),
  openSelector: () => ipcRenderer.invoke('region:open-selector'),
  commitRegion: (payload) => ipcRenderer.invoke('region:commit', payload),
  cancelRegion: () => ipcRenderer.invoke('region:cancel'),
  getRecordingState: () => ipcRenderer.invoke('recording:state-get'),
  startRecording: () => ipcRenderer.invoke('recording:start'),
  controlRecording: (action) => ipcRenderer.invoke('recording:control', { action }),
  getRecordingConfig: () => ipcRenderer.invoke('recording:config-get'),
  recordingStarted: (payload) => ipcRenderer.invoke('recording:started', payload),
  recordingChunk: (chunk) => ipcRenderer.invoke('recording:chunk', chunk),
  recordingFinalize: (payload) => ipcRenderer.invoke('recording:finalize', payload),
  recordingFail: (payload) => ipcRenderer.invoke('recording:fail', payload),
  listRecordings: () => ipcRenderer.invoke('recordings:list'),
  renameRecording: (id, title) => ipcRenderer.invoke('recordings:rename', { id, title }),
  deleteRecording: (id) => ipcRenderer.invoke('recordings:delete', { id }),
  revealRecording: (id) => ipcRenderer.invoke('recordings:reveal', { id }),
  startExport: (id) => ipcRenderer.invoke('export:start', { id }),
  cancelExport: (id) => ipcRenderer.invoke('export:cancel', { id }),
  listPresets: () => ipcRenderer.invoke('presets:list'),
  createPreset: (payload) => ipcRenderer.invoke('presets:create', payload),
  renamePreset: (id, name) => ipcRenderer.invoke('presets:rename', { id, name }),
  deletePreset: (id) => ipcRenderer.invoke('presets:delete', { id }),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: Partial<Settings>) => ipcRenderer.invoke('settings:set', patch),
  pickDirectory: () => ipcRenderer.invoke('dialog:pick-dir'),
  onRecordingState: (cb) =>
    subscribe<{ state: import('../shared/types').RecordingState }>('recording:state', (p) =>
      cb(p.state)
    ),
  onRecordingCommand: (cb) =>
    subscribe<{ action: ControlAction }>('recording:command', (p) => cb(p.action)),
  onRecordingsChanged: (cb) => subscribe<void>('recordings:changed', () => cb()),
  onRegionChanged: (cb) => subscribe<Region>('region:changed', cb),
  onExportProgress: (cb) => subscribe<ExportProgressPayload>('export:progress', cb),
  onExportDone: (cb) => subscribe<ExportDonePayload>('export:done', cb)
}

contextBridge.exposeInMainWorld('api', api)
