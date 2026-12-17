import { useCallback, useEffect, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import type { AppInfo } from '@shared/ipc'
import type { Quality, Settings } from '@shared/types'

type Props = {
  settings: Settings | null
  onSettingsChange: (settings: Settings) => void
  onToast: (message: string, tone?: 'info' | 'error' | 'success') => void
}

export function SettingsPage({ settings, onSettingsChange, onToast }: Props) {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [startStop, setStartStop] = useState('')
  const [pauseResume, setPauseResume] = useState('')

  useEffect(() => {
    void window.api.getAppInfo().then(setAppInfo).catch(() => setAppInfo(null))
  }, [])

  useEffect(() => {
    if (!settings) return
    setStartStop(settings.shortcuts.startStop)
    setPauseResume(settings.shortcuts.pauseResume)
  }, [settings])

  const ensureMicPermission = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((t) => t.stop())
      await navigator.mediaDevices.enumerateDevices()
    } catch {
      // 设置页仅尝试请求权限，失败不阻断
    }
  }, [])

  useEffect(() => {
    void ensureMicPermission()
  }, [ensureMicPermission])

  const patchSettings = async (patch: Partial<Settings>) => {
    try {
      const next = await window.api.setSettings(patch)
      onSettingsChange(next)
    } catch (e) {
      onToast(e instanceof Error ? e.message : '保存设置失败', 'error')
    }
  }

  const pickDir = async () => {
    try {
      const dir = await window.api.pickDirectory()
      if (dir) {
        await patchSettings({ recordingsDir: dir })
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '选择目录失败', 'error')
    }
  }

  const saveShortcuts = async () => {
    const nextStart = startStop.trim()
    const nextPause = pauseResume.trim()
    if (!nextStart || !nextPause) {
      onToast('快捷键不能为空', 'error')
      return
    }
    await patchSettings({
      shortcuts: { startStop: nextStart, pauseResume: nextPause }
    })
    onToast('快捷键已保存', 'success')
  }

  if (!settings) {
    return <div className="p-6 text-sm text-slate-500">加载设置中…</div>
  }

  return (
    <div className="flex h-full flex-col gap-5 overflow-auto p-5">
      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-800">录制目录</h2>
        <div className="flex flex-wrap items-center gap-2">
          <input
            readOnly
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1.5 text-sm text-slate-700"
            value={settings.recordingsDir}
          />
          <button
            type="button"
            onClick={() => void pickDir()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
          >
            <FolderOpen size={14} />
            选择…
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">更改仅影响新录制，已有记录保留原路径。</p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-800">默认参数</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldSelect
            label="帧率"
            value={String(settings.fps)}
            options={[
              { value: '30', label: '30 fps' },
              { value: '60', label: '60 fps' }
            ]}
            onChange={(v) => void patchSettings({ fps: Number(v) as 30 | 60 })}
          />
          <FieldSelect
            label="画质"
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
        <div className="mt-3 flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300"
              checked={settings.captureSystemAudio}
              onChange={(e) => void patchSettings({ captureSystemAudio: e.target.checked })}
            />
            默认录制系统声音
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 rounded border-slate-300"
              checked={settings.captureMic}
              onChange={(e) => void patchSettings({ captureMic: e.target.checked })}
            />
            默认录制麦克风
          </label>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-800">快捷键</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-slate-700">
            <span className="text-slate-500">开始 / 停止</span>
            <input
              className="rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm"
              value={startStop}
              onChange={(e) => setStartStop(e.target.value)}
              placeholder="CommandOrControl+Shift+R"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-slate-700">
            <span className="text-slate-500">暂停 / 继续</span>
            <input
              className="rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm"
              value={pauseResume}
              onChange={(e) => setPauseResume(e.target.value)}
              placeholder="CommandOrControl+Shift+P"
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          使用 Electron 加速器格式，例如 CommandOrControl+Shift+R。
        </p>
        <button
          type="button"
          onClick={() => void saveShortcuts()}
          className="mt-3 rounded-md bg-sky-600 px-3 py-1.5 text-sm text-white hover:bg-sky-700"
        >
          保存快捷键
        </button>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-medium text-slate-800">应用信息</h2>
        <dl className="grid gap-1 text-sm text-slate-600">
          <div className="flex gap-2">
            <dt className="w-24 text-slate-500">版本</dt>
            <dd>{appInfo?.version ?? '—'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-24 text-slate-500">ffmpeg</dt>
            <dd>
              {appInfo == null
                ? '—'
                : appInfo.ffmpegAvailable
                  ? '可用'
                  : '不可用（导出 MP4 将禁用）'}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  )
}

function FieldSelect({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-slate-700">
      <span className="text-slate-500">{label}</span>
      <select
        className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
        value={value}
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
