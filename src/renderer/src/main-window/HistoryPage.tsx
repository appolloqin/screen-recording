import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  Download,
  FolderOpen,
  Mic,
  Pencil,
  Play,
  Trash2,
  Volume2,
  X
} from 'lucide-react'
import type { ExportDonePayload, ExportProgressPayload } from '@shared/ipc'
import type { Recording } from '@shared/types'
import { PreviewModal } from './PreviewModal'
import { formatDateTime, formatDuration, formatFileSize } from './utils'

type Props = {
  onToast: (message: string, tone?: 'info' | 'error' | 'success') => void
}

type ExportState = { percent: number } | null

export function HistoryPage({ onToast }: Props) {
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<{ id: string; title: string } | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [exporting, setExporting] = useState<Record<string, ExportState>>({})

  const refresh = useCallback(async () => {
    try {
      const list = await window.api.listRecordings()
      setRecordings(list)
    } catch (e) {
      onToast(e instanceof Error ? e.message : '加载历史失败', 'error')
    } finally {
      setLoading(false)
    }
  }, [onToast])

  useEffect(() => {
    void refresh()
    const offChanged = window.api.onRecordingsChanged(() => {
      void refresh()
    })
    const offProgress = window.api.onExportProgress((p: ExportProgressPayload) => {
      setExporting((prev) => ({ ...prev, [p.id]: { percent: p.percent } }))
    })
    const offDone = window.api.onExportDone((p: ExportDonePayload) => {
      setExporting((prev) => {
        const next = { ...prev }
        delete next[p.id]
        return next
      })
      if (p.error) {
        onToast(p.error, 'error')
      } else if (p.path) {
        onToast('导出完成', 'success')
      }
      void refresh()
    })
    return () => {
      offChanged()
      offProgress()
      offDone()
    }
  }, [onToast, refresh])

  const startRename = (r: Recording) => {
    setRenamingId(r.id)
    setRenameValue(r.title)
  }

  const commitRename = async () => {
    if (!renamingId) return
    const title = renameValue.trim()
    if (!title) {
      onToast('标题不能为空', 'error')
      return
    }
    try {
      await window.api.renameRecording(renamingId, title)
      setRenamingId(null)
      void refresh()
    } catch (e) {
      onToast(e instanceof Error ? e.message : '重命名失败', 'error')
    }
  }

  const handleExport = async (id: string) => {
    try {
      setExporting((prev) => ({ ...prev, [id]: { percent: 0 } }))
      const result = await window.api.startExport(id)
      if (result === null) {
        setExporting((prev) => {
          const next = { ...prev }
          delete next[id]
          return next
        })
      }
    } catch (e) {
      setExporting((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      onToast(e instanceof Error ? e.message : '导出失败', 'error')
    }
  }

  const handleCancelExport = async (id: string) => {
    try {
      await window.api.cancelExport(id)
    } catch (e) {
      onToast(e instanceof Error ? e.message : '取消导出失败', 'error')
    }
  }

  const handleReveal = async (id: string) => {
    try {
      await window.api.revealRecording(id)
    } catch (e) {
      onToast(e instanceof Error ? e.message : '打开文件夹失败', 'error')
    }
  }

  const handleDelete = async (r: Recording) => {
    if (!window.confirm(`确定删除「${r.title}」？此操作不可恢复。`)) return
    try {
      const result = await window.api.deleteRecording(r.id)
      void refresh()
      if (result?.warning) onToast(result.warning, 'info')
    } catch (e) {
      void refresh()
      onToast(e instanceof Error ? e.message : '删除失败', 'error')
    }
  }

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">加载中…</div>
  }

  if (recordings.length === 0) {
    return <div className="p-6 text-sm text-slate-500">暂无录制记录</div>
  }

  return (
    <div className="h-full overflow-auto p-5">
      <ul className="flex flex-col gap-3">
        {recordings.map((r) => {
          const exportState = exporting[r.id]
          const canPreview = r.status === 'ready'
          return (
            <li
              key={r.id}
              className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {renamingId === r.id ? (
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
                        className="rounded-md bg-sky-600 px-2 py-1 text-xs text-white hover:bg-sky-700"
                        onClick={() => void commitRename()}
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600"
                        onClick={() => setRenamingId(null)}
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <h3 className="truncate text-sm font-medium text-slate-900">{r.title}</h3>
                  )}
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{formatDuration(r.duration_ms)}</span>
                    <span>
                      {r.width}×{r.height}
                    </span>
                    <span>{formatFileSize(r.file_size)}</span>
                    <span>{formatDateTime(r.created_at)}</span>
                    {r.has_system_audio === 1 && (
                      <span className="inline-flex items-center gap-0.5 text-slate-600">
                        <Volume2 size={12} /> 系统音
                      </span>
                    )}
                    {r.has_mic_audio === 1 && (
                      <span className="inline-flex items-center gap-0.5 text-slate-600">
                        <Mic size={12} /> 麦克风
                      </span>
                    )}
                    {r.status === 'failed' && (
                      <span className="text-red-600">失败</span>
                    )}
                    {r.status === 'recording' && (
                      <span className="text-amber-600">录制中</span>
                    )}
                  </div>
                  {r.error_message && (
                    <p className="mt-1 text-xs text-amber-700">{r.error_message}</p>
                  )}
                  {exportState && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-sky-500 transition-all"
                          style={{
                            width: `${Math.min(100, Math.max(0, exportState.percent))}%`
                          }}
                        />
                      </div>
                      <span className="w-10 text-right text-xs text-slate-500">
                        {Math.round(exportState.percent)}%
                      </span>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-50"
                        onClick={() => void handleCancelExport(r.id)}
                      >
                        <X size={12} />
                        取消
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  <IconBtn
                    label="预览"
                    disabled={!canPreview}
                    onClick={() => setPreview({ id: r.id, title: r.title })}
                  >
                    <Play size={14} />
                  </IconBtn>
                  <IconBtn label="重命名" onClick={() => startRename(r)}>
                    <Pencil size={14} />
                  </IconBtn>
                  <IconBtn
                    label="导出 MP4"
                    disabled={!canPreview || !!exportState}
                    onClick={() => void handleExport(r.id)}
                  >
                    <Download size={14} />
                  </IconBtn>
                  <IconBtn label="打开文件夹" onClick={() => void handleReveal(r.id)}>
                    <FolderOpen size={14} />
                  </IconBtn>
                  <IconBtn
                    label="删除"
                    danger
                    disabled={!!exportState}
                    onClick={() => void handleDelete(r)}
                  >
                    <Trash2 size={14} />
                  </IconBtn>
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      {preview && (
        <PreviewModal
          recordingId={preview.id}
          title={preview.title}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  )
}

function IconBtn({
  children,
  label,
  onClick,
  disabled,
  danger
}: {
  children: ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs disabled:opacity-40 ${
        danger
          ? 'border-red-200 text-red-600 hover:bg-red-50'
          : 'border-slate-300 text-slate-600 hover:bg-slate-50'
      }`}
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}
