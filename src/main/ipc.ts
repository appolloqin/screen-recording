import { ipcMain } from 'electron'
import type { AppContext } from './app-context'
import type { ControlAction } from '@shared/ipc'
import type { Region, Settings } from '@shared/types'

export function registerIpc(ctx: AppContext): void {
  ipcMain.handle('app:info', () => ({
    version: '0.1.0',
    ffmpegAvailable: ctx.ffmpegAvailable
  }))

  ipcMain.handle('displays:list', () => ctx.listDisplays())

  ipcMain.handle('region:get', () => ctx.region)
  ipcMain.handle('region:set', (_e, region: Region) => ctx.setRegion(region))
  ipcMain.handle('region:open-selector', () => {
    ctx.openSelector()
  })
  ipcMain.handle(
    'region:commit',
    (
      _e,
      payload: { displayId: string; x: number; y: number; width: number; height: number; dpr: number }
    ) => ctx.commitRegion(payload)
  )
  ipcMain.handle('region:cancel', () => {
    ctx.cancelRegion()
  })

  ipcMain.handle('recording:state-get', () => ctx.getState())
  ipcMain.handle('recording:start', async () => {
    await ctx.startRecording()
  })
  ipcMain.handle('recording:control', (_e, payload: { action: ControlAction }) => {
    ctx.dispatchControl(payload.action)
  })
  ipcMain.handle('recording:config-get', () => ctx.getConfig())
  ipcMain.handle(
    'recording:started',
    async (
      _e,
      payload: {
        width: number
        height: number
        bitrate: number
        hasSystemAudio: boolean
        hasMicAudio: boolean
      }
    ) => ctx.onStarted(payload)
  )
  ipcMain.handle('recording:chunk', async (_e, chunk: ArrayBuffer) => ctx.onChunk(chunk))
  ipcMain.handle(
    'recording:finalize',
    async (_e, payload: { durationMs: number; frames: number }) => ctx.onFinalize(payload)
  )
  ipcMain.handle('recording:fail', async (_e, payload: { message: string }) => {
    await ctx.onFail(payload.message)
  })

  ipcMain.handle('recordings:list', () => ctx.recordings.list())
  ipcMain.handle('recordings:rename', (_e, payload: { id: string; title: string }) =>
    ctx.recordings.rename(payload.id, payload.title)
  )
  ipcMain.handle('recordings:delete', async (_e, payload: { id: string }) => {
    await ctx.deleteRecording(payload.id)
  })
  ipcMain.handle('recordings:reveal', (_e, payload: { id: string }) => {
    ctx.revealRecording(payload.id)
  })

  ipcMain.handle('export:start', async (_e, payload: { id: string }) => ctx.startExport(payload.id))
  ipcMain.handle('export:cancel', (_e, payload: { id: string }) => {
    ctx.cancelExport(payload.id)
  })

  ipcMain.handle('presets:list', () => ctx.presets.list())
  ipcMain.handle(
    'presets:create',
    (
      _e,
      payload: {
        name: string
        display_id: string
        x: number
        y: number
        width: number
        height: number
      }
    ) => ctx.presets.create(payload)
  )
  ipcMain.handle('presets:rename', (_e, payload: { id: string; name: string }) =>
    ctx.presets.rename(payload.id, payload.name)
  )
  ipcMain.handle('presets:delete', (_e, payload: { id: string }) => {
    ctx.presets.delete(payload.id)
  })

  ipcMain.handle('settings:get', () => ctx.settings())
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => ctx.setSettings(patch))
  ipcMain.handle('dialog:pick-dir', () => ctx.pickDirectory())
}
