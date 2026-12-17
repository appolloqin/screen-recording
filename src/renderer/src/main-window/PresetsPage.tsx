import { useState } from 'react'
import { Check, Pencil, Trash2 } from 'lucide-react'
import type { DisplayInfo, Region, RegionPreset } from '@shared/types'
import { displayLabel, findDisplay, primaryDisplay } from './utils'

type Props = {
  presets: RegionPreset[]
  displays: DisplayInfo[]
  onToast: (message: string, tone?: 'info' | 'error' | 'success') => void
  onRegionChange: (region: Region) => void
  onPresetsChange: () => void
}

export function PresetsPage({
  presets,
  displays,
  onToast,
  onRegionChange,
  onPresetsChange
}: Props) {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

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
      } else {
        onToast(`已应用预设「${preset.name}」`, 'success')
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : '应用预设失败', 'error')
    }
  }

  const commitRename = async () => {
    if (!renamingId) return
    const name = renameValue.trim()
    if (!name) {
      onToast('名称不能为空', 'error')
      return
    }
    try {
      await window.api.renamePreset(renamingId, name)
      setRenamingId(null)
      onPresetsChange()
    } catch (e) {
      onToast(e instanceof Error ? e.message : '重命名失败', 'error')
    }
  }

  const handleDelete = async (p: RegionPreset) => {
    if (!window.confirm(`确定删除预设「${p.name}」？`)) return
    try {
      await window.api.deletePreset(p.id)
      onPresetsChange()
    } catch (e) {
      onToast(e instanceof Error ? e.message : '删除失败', 'error')
    }
  }

  if (presets.length === 0) {
    return (
      <div className="p-6 text-sm text-slate-500">
        暂无区域预设。可在选择区域时保存为预设。
      </div>
    )
  }

  return (
    <div className="h-full overflow-auto p-5">
      <ul className="flex flex-col gap-3">
        {presets.map((p) => {
          const display = findDisplay(displays, p.display_id)
          const idx = display ? displays.indexOf(display) : -1
          return (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="min-w-0 flex-1">
                {renamingId === p.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
                      value={renameValue}
                      autoFocus
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename()
                        if (e.key === 'Escape') setRenamingId(null)
                      }}
                    />
                    <button
                      type="button"
                      className="rounded-md bg-sky-600 px-2 py-1 text-xs text-white"
                      onClick={() => void commitRename()}
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                      onClick={() => setRenamingId(null)}
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <h3 className="truncate text-sm font-medium text-slate-900">{p.name}</h3>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  {displayLabel(display, Math.max(idx, 0))} · {p.width}×{p.height} @ ({p.x},{' '}
                  {p.y})
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                  onClick={() => void applyPreset(p)}
                >
                  <Check size={14} />
                  应用
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                  onClick={() => {
                    setRenamingId(p.id)
                    setRenameValue(p.name)
                  }}
                >
                  <Pencil size={14} />
                  重命名
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                  onClick={() => void handleDelete(p)}
                >
                  <Trash2 size={14} />
                  删除
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
