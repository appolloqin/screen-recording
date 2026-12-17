import type { DisplayInfo } from '@shared/types'

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const totalSec = Math.floor(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function displayLabel(display: DisplayInfo | undefined, index: number): string {
  if (!display) return '未知屏幕'
  if (display.isPrimary) return '主屏'
  return `屏幕 ${index + 1}`
}

export function findDisplay(
  displays: DisplayInfo[],
  displayId: string
): DisplayInfo | undefined {
  // 空 id 无法唯一匹配，交给调用方用主屏回退
  if (!displayId) return undefined
  return displays.find((d) => d.id === displayId)
}

export function primaryDisplay(displays: DisplayInfo[]): DisplayInfo | undefined {
  return displays.find((d) => d.isPrimary) ?? displays[0]
}

export function physicalSize(display: DisplayInfo): { width: number; height: number } {
  return {
    width: Math.round(display.bounds.width * display.scaleFactor),
    height: Math.round(display.bounds.height * display.scaleFactor)
  }
}
