import { useCallback, useEffect, useState } from 'react'
import type { DisplayInfo, RecordingState, Region, RegionPreset, Settings } from '@shared/types'
import { HistoryPage } from './HistoryPage'
import { Nav, type TabId } from './Nav'
import { PresetsPage } from './PresetsPage'
import { RecordPage } from './RecordPage'
import { SettingsPage } from './SettingsPage'
import { ToastStack, type ToastItem } from './Toast'

export function App() {
  const [tab, setTab] = useState<TabId>('record')
  const [region, setRegion] = useState<Region | null>(null)
  const [displays, setDisplays] = useState<DisplayInfo[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [presets, setPresets] = useState<RegionPreset[]>([])
  const [recordingState, setRecordingState] = useState<RecordingState>('idle')
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info') => {
      setToasts((prev) => [...prev, { id: Date.now() + Math.random(), message, tone }])
    },
    []
  )

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const refreshPresets = useCallback(async () => {
    try {
      const list = await window.api.listPresets()
      setPresets(list)
    } catch {
      // 预设加载失败不阻断主界面
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const boot = async () => {
      try {
        const [r, d, s, state] = await Promise.all([
          window.api.getRegion(),
          window.api.listDisplays(),
          window.api.getSettings(),
          window.api.getRecordingState()
        ])
        if (cancelled) return
        setRegion(r)
        setDisplays(d)
        setSettings(s)
        setRecordingState(state)
        await refreshPresets()
      } catch (e) {
        if (!cancelled) {
          pushToast(e instanceof Error ? e.message : '初始化失败', 'error')
        }
      }
    }

    void boot()

    const offState = window.api.onRecordingState((state) => {
      setRecordingState(state)
    })
    const offRegion = window.api.onRegionChanged((next) => {
      setRegion(next)
      void window.api.listDisplays().then(setDisplays).catch(() => undefined)
      void refreshPresets()
    })
    const offRecordings = window.api.onRecordingsChanged(() => {
      // 历史页自行刷新；此处可顺带刷新预设（选择器可能新建了预设）
      void refreshPresets()
    })

    return () => {
      cancelled = true
      offState()
      offRegion()
      offRecordings()
    }
  }, [pushToast, refreshPresets])

  return (
    <div className="flex h-screen bg-slate-100 text-slate-900">
      <Nav active={tab} onChange={setTab} />
      <main className="min-w-0 flex-1 overflow-hidden">
        {tab === 'record' && (
          <RecordPage
            region={region}
            displays={displays}
            settings={settings}
            recordingState={recordingState}
            presets={presets}
            onToast={pushToast}
            onSettingsChange={setSettings}
            onRegionChange={setRegion}
          />
        )}
        {tab === 'history' && <HistoryPage onToast={pushToast} />}
        {tab === 'presets' && (
          <PresetsPage
            presets={presets}
            displays={displays}
            onToast={pushToast}
            onRegionChange={setRegion}
            onPresetsChange={() => void refreshPresets()}
          />
        )}
        {tab === 'settings' && (
          <SettingsPage
            settings={settings}
            onSettingsChange={setSettings}
            onToast={pushToast}
          />
        )}
      </main>
      <ToastStack items={toasts} onDismiss={dismissToast} />
    </div>
  )
}
