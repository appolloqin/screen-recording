import { useCallback, useEffect, useState } from 'react'
import { FolderOpen, Fullscreen, MapPin, Mic, Play, Volume2 } from 'lucide-react'
import type { DisplayInfo, Quality, RecordingState, Region, RegionPreset, Settings } from '@shared/types'
import { displayLabel, findDisplay, physicalSize, primaryDisplay } from './utils'

type MicDevice = { deviceId: string; label: string }

type Props = {
  region: Region | null
  displays: DisplayInfo[]
  settings: Settings | null
  recordingState: RecordingState
  presets: RegionPreset[]
  onToast: (message: string, tone?: 'info' | 'error' | 'success') => void
  onSettingsChange: (settings: Settings) => void
  onRegionChange: (region: Region) => void
}

export function RecordPage({
  region,
  displays,
  settings,
  recordingState,
  presets,
  onToast,
  onSettingsChange,
  onRegionChange
}: Props) {
  const [micDevices, setMicDevices] = useState<MicDevice[]>([])
  const [micError, setMicError] = useState<string | null>(null)
  const busy = recordingState !== 'idle'

  const loadMicDevices = useCallback(async () => {
    setMicError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((t) => t.stop())
    } catch {
      setMicError('无法获取麦克风权限，设备列表可能不完整')
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const mics = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `麦克风 ${i + 1}`
        }))
      setMicDevices(mics)
    } catch {
      setMicError('枚举麦克风设备失败')
    }
  }, [])

  useEffect(() => {
    void loadMicDevices()
    const onChange = () => void loadMicDevices()
    navigator.mediaDevices.addEventListener('devicechange', onChange)
    return () => navigator.mediaDevices.removeEventListener('devicechange', onChange)
  }, [loadMicDevices])

  const patchSettings = async (patch: Partial<Settings>) => {
    try {
      const next = await window.api.setSettings(patch)
      onSettingsChange(next)
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存设置失败', 'error')
    }
  }

  const handleSelectRegion = async () => {
    try {
      await window.api.openSelector()
    } catch (e) {
      onToast(e instanceof Error ? e.message : '打开区域选择失败', 'error')
    }
  }

  const handleFullscreen = async () => {
    try {
      const list = await window.api.listDisplays()
      const target =
        (region ? findDisplay(list, region.displayId) : undefined) ?? primaryDisplay(list)
      if (!target) {
        onToast('未找到可用屏幕', 'error')
        return
      }
      const size = physicalSize(target)
      const next = await window.api.setRegion({
        displayId: target.id,
        x: 0,
        y: 0,
        width: size.width,
        height: size.height
      })
      onRegionChange(next)
      const label = displayLabel(target, Math.max(list.indexOf(target), 0))
      const already =
        region != null &&
        region.displayId === next.displayId &&
        region.x === next.x &&
        region.y === next.y &&
        region.width === next.width &&
        region.height === next.height
      onToast(
        already
          ? `当前已是${label}全屏（${next.width}×${next.height}）`
          : `已设为${label}全屏（${next.width}×${next.height}）`,
        already ? 'info' : 'success'
      )
    } catch (e) {
      onToast(e instanceof Error ? e.message : '设置全屏区域失败', 'error')
    }
  }

  const applyPreset = async (preset: RegionPreset) => {
    const matched = findDisplay(displays, preset.display_id)
    const fallback = !matched
    const display = matched ?? primaryDisplay(displays)
    if (!display) {
      onToast('未找到可用屏幕', 'error')
      return
    }
    try {
      const next = await window.api.setRegion({
        displayId: display.id,
        x: preset.x,
        y: preset.y,
        width: preset.width,
        height: preset.height
      })
      onRegionChange(next)
      if (fallback) {
        onToast('屏幕已变化，已改用主屏', 'info')
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '应用预设失败', 'error')
    }
  }

  const handleStart = async () => {
    try {
      await window.api.startRecording()
    } catch (e) {
      onToast(e instanceof Error ? e.message : '开始录制失败', 'error')
    }
  }

  const handlePickRecordingsDir = async () => {
    try {
      const dir = await window.api.pickDirectory()
      if (!dir) return
      await patchSettings({ recordingsDir: dir })
      onToast('录制保存目录已更新', 'success')
    } catch (e) {
      onToast(e instanceof Error ? e.message : '选择目录失败', 'error')
    }
  }

  const display =
    region != null
      ? (findDisplay(displays, region.displayId) ?? primaryDisplay(displays))
      : primaryDisplay(displays)
  const displayIndex = display ? displays.indexOf(display) : -1
  const displayRes = display ? physicalSize(display) : null

  if (!settings) {
    return <div className="p-6 text-sm text-slate-500">加载设置中…</div>
  }

  return (
    <div className="flex h-full flex-col gap-5 overflow-auto p-5">
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-800">
          <MapPin size={16} className="text-sky-600" />
          当前区域
        </div>
        {region ? (
          <div className="grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
            <div>
              屏幕：{displayLabel(display, Math.max(displayIndex, 0))}
              {displayRes ? `（${displayRes.width}×${displayRes.height}）` : ''}
            </div>
            <div>
              区域：{region.width}×{region.height} @ ({region.x}, {region.y})
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">尚未加载区域</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSelectRegion()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            选择区域
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            title="将录制区域设为当前屏幕的全屏"
          >
            <Fullscreen size={14} />
            全屏
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-800">音频</h2>
        <div className="flex flex-col gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={settings.captureSystemAudio}
              disabled={busy}
              onChange={(e) => void patchSettings({ captureSystemAudio: e.target.checked })}
              className="size-4 rounded border-slate-300"
            />
            <Volume2 size={14} className="text-slate-500" />
            系统声音
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={settings.captureMic}
              disabled={busy}
              onChange={(e) => void patchSettings({ captureMic: e.target.checked })}
              className="size-4 rounded border-slate-300"
            />
            <Mic size={14} className="text-slate-500" />
            麦克风
          </label>
          <div className="flex items-center gap-2 pl-6">
            <select
              className="w-full max-w-md rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm disabled:opacity-50"
              value={settings.micDeviceId ?? ''}
              disabled={busy || !settings.captureMic}
              onChange={(e) =>
                void patchSettings({ micDeviceId: e.target.value || null })
              }
            >
              <option value="">系统默认</option>
              {micDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          {micError && <p className="pl-6 text-xs text-amber-700">{micError}</p>}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-800">录制参数</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldSelect
            label="帧率"
            disabled={busy}
            value={String(settings.fps)}
            options={[
              { value: '30', label: '30 fps' },
              { value: '60', label: '60 fps' }
            ]}
            onChange={(v) => void patchSettings({ fps: Number(v) as 30 | 60 })}
          />
          <FieldSelect
            label="画质"
            disabled={busy}
            value={settings.quality}
            options={[
              { value: 'low', label: '低' },
              { value: 'medium', label: '中' },
              { value: 'high', label: '高' }
            ]}
            onChange={(v) => void patchSettings({ quality: v as Quality })}
          />
          <FieldSelect
            label="输出缩放"
            disabled={busy}
            value={String(settings.outputScale)}
            options={[
              { value: '1', label: '100%' },
              { value: '0.75', label: '75%' },
              { value: '0.5', label: '50%' }
            ]}
            onChange={(v) =>
              void patchSettings({ outputScale: Number(v) as 1 | 0.75 | 0.5 })
            }
          />
          <FieldSelect
            label="倒计时"
            disabled={busy}
            value={String(settings.countdownSeconds)}
            options={[
              { value: '0', label: '无' },
              { value: '3', label: '3 秒' },
              { value: '5', label: '5 秒' }
            ]}
            onChange={(v) =>
              void patchSettings({ countdownSeconds: Number(v) as 0 | 3 | 5 })
            }
          />
        </div>
      </section>

      {presets.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-medium text-slate-800">常用预设</h2>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={busy}
                onClick={() => void applyPreset(p)}
                className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                title={`${p.width}×${p.height}`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-800">保存位置</h2>
        <div className="flex flex-wrap items-center gap-2">
          <input
            readOnly
            title={settings.recordingsDir}
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-xs text-slate-700"
            value={settings.recordingsDir}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePickRecordingsDir()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <FolderOpen size={14} />
            更改…
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">仅影响之后的新录制；也可在「设置」中修改。</p>
      </section>

      <div className="mt-auto flex items-center gap-3 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleStart()}
          className="inline-flex items-center gap-2 rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play size={16} fill="currentColor" />
          开始录制
        </button>
        {busy && (
          <span className="text-sm text-slate-500">
            {recordingState === 'countdown' && '倒计时中…'}
            {recordingState === 'recording' && '录制中…'}
            {recordingState === 'paused' && '已暂停'}
            {recordingState === 'finalizing' && '正在收尾…'}
          </span>
        )}
      </div>
    </div>
  )
}

function FieldSelect({
  label,
  value,
  options,
  disabled,
  onChange
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  disabled?: boolean
  onChange: (value: string) => void
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-slate-700">
      <span className="text-slate-500">{label}</span>
      <select
        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 disabled:opacity-50"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}
