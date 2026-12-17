import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { toPhysicalRegion } from '@shared/geometry'
import type { DisplayInfo } from '@shared/types'

interface CssRect {
  x: number
  y: number
  width: number
  height: number
}

function normalizeRect(a: { x: number; y: number }, b: { x: number; y: number }): CssRect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y)
  }
}

async function resolveDisplay(): Promise<DisplayInfo> {
  const displays = await window.api.listDisplays()
  const sx = window.screenX
  const sy = window.screenY
  const hit = displays.find(
    (d) =>
      sx >= d.bounds.x &&
      sx < d.bounds.x + d.bounds.width &&
      sy >= d.bounds.y &&
      sy < d.bounds.y + d.bounds.height
  )
  return hit ?? displays.find((d) => d.isPrimary) ?? displays[0]!
}

function clampCssRect(r: CssRect, maxW: number, maxH: number): CssRect {
  let { x, y, width, height } = r
  width = Math.max(width, 16 / (window.devicePixelRatio || 1))
  height = Math.max(height, 16 / (window.devicePixelRatio || 1))
  if (x < 0) x = 0
  if (y < 0) y = 0
  if (x + width > maxW) x = Math.max(0, maxW - width)
  if (y + height > maxH) y = Math.max(0, maxH - height)
  if (x + width > maxW) width = maxW - x
  if (y + height > maxH) height = maxH - y
  return { x, y, width, height }
}

export function SelectorApp() {
  const [dragging, setDragging] = useState(false)
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null)
  const [current, setCurrent] = useState<{ x: number; y: number } | null>(null)
  const [rect, setRect] = useState<CssRect | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** 确认后可编辑的物理像素：x/y/宽/高（字符串便于输入过程中不打断） */
  const [physDraft, setPhysDraft] = useState({ x: '0', y: '0', w: '0', h: '0' })
  const [moving, setMoving] = useState(false)
  const dpr = window.devicePixelRatio || 1
  const dragRef = useRef({ dragging: false, origin: null as { x: number; y: number } | null })
  const moveRef = useRef<{
    active: boolean
    startX: number
    startY: number
    orig: CssRect
  } | null>(null)

  const liveRect =
    dragging && origin && current
      ? normalizeRect(origin, current)
      : confirmed && rect
        ? rect
        : null

  const physSize = liveRect
    ? {
        x: Math.round(liveRect.x * dpr),
        y: Math.round(liveRect.y * dpr),
        w: Math.round(liveRect.width * dpr),
        h: Math.round(liveRect.height * dpr)
      }
    : null

  const syncPhysFromRect = useCallback(
    (r: CssRect) => {
      setPhysDraft({
        x: String(Math.round(r.x * dpr)),
        y: String(Math.round(r.y * dpr)),
        w: String(Math.round(r.width * dpr)),
        h: String(Math.round(r.height * dpr))
      })
    },
    [dpr]
  )

  /** 用物理像素草稿更新框选矩形（失焦 / 回车时调用） */
  const applyPhysDraft = useCallback(() => {
    const x = Math.max(0, Math.round(Number(physDraft.x)) || 0)
    const y = Math.max(0, Math.round(Number(physDraft.y)) || 0)
    const w = Math.max(16, Math.round(Number(physDraft.w)) || 16)
    const h = Math.max(16, Math.round(Number(physDraft.h)) || 16)
    const css: CssRect = {
      x: x / dpr,
      y: y / dpr,
      width: w / dpr,
      height: h / dpr
    }
    const clamped = clampCssRect(css, window.innerWidth, window.innerHeight)
    setRect(clamped)
    syncPhysFromRect(clamped)
    setError(null)
  }, [physDraft, dpr, syncPhysFromRect])

  const finishDrag = useCallback(
    (point: { x: number; y: number }) => {
      const { dragging: isDragging, origin: o } = dragRef.current
      if (!isDragging || !o) return
      const next = normalizeRect(o, point)
      dragRef.current = { dragging: false, origin: null }
      setDragging(false)
      setOrigin(null)
      setCurrent(null)
      if (next.width < 2 || next.height < 2) {
        setRect(null)
        setConfirmed(false)
        return
      }
      setRect(next)
      setConfirmed(true)
      syncPhysFromRect(next)
      setError(null)
    },
    [syncPhysFromRect]
  )

  const finishMove = useCallback(() => {
    if (!moveRef.current?.active || !rect) {
      moveRef.current = null
      setMoving(false)
      return
    }
    moveRef.current = null
    setMoving(false)
    syncPhysFromRect(rect)
  }, [rect, syncPhysFromRect])

  const onMovePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!confirmed || !rect || e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    moveRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...rect }
    }
    setMoving(true)
    setError(null)
  }

  const onMovePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const m = moveRef.current
    if (!m?.active) return
    e.stopPropagation()
    const dx = e.clientX - m.startX
    const dy = e.clientY - m.startY
    const next = clampCssRect(
      {
        x: m.orig.x + dx,
        y: m.orig.y + dy,
        width: m.orig.width,
        height: m.orig.height
      },
      window.innerWidth,
      window.innerHeight
    )
    setRect(next)
    syncPhysFromRect(next)
  }

  const onMovePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!moveRef.current?.active) return
    e.stopPropagation()
    finishMove()
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (confirmed) return
    if (e.button !== 0) return
    const point = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { dragging: true, origin: point }
    setDragging(true)
    setOrigin(point)
    setCurrent(point)
    setRect(null)
    setConfirmed(false)
    setError(null)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (moveRef.current?.active) return
    if (!dragRef.current.dragging) return
    setCurrent({ x: e.clientX, y: e.clientY })
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (moveRef.current?.active) {
      finishMove()
      return
    }
    if (!dragRef.current.dragging) return
    finishDrag({ x: e.clientX, y: e.clientY })
  }

  const onPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (moveRef.current?.active) {
      finishMove()
      return
    }
    if (!dragRef.current.dragging) return
    finishDrag({ x: e.clientX, y: e.clientY })
  }

  useEffect(() => {
    const onBlur = () => {
      if (moveRef.current?.active) {
        finishMove()
        return
      }
      if (!dragRef.current.dragging || !dragRef.current.origin) return
      const cur = current ?? dragRef.current.origin
      finishDrag(cur)
    }
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, [current, finishDrag, finishMove])

  const commit = useCallback(async () => {
    if (!rect || busy) return
    setBusy(true)
    setError(null)
    try {
      const display = await resolveDisplay()
      await window.api.commitRegion({
        displayId: display.id,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        dpr
      })
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : '确认区域失败')
    }
  }, [rect, busy, dpr])

  const cancel = useCallback(async () => {
    try {
      await window.api.cancelRegion()
    } catch {
      /* ignore */
    }
  }, [])

  const savePreset = useCallback(async () => {
    if (!rect || busy) return
    const name = presetName.trim()
    if (!name) {
      setError('请输入预设名称')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const display = await resolveDisplay()
      const physW = Math.round(display.bounds.width * display.scaleFactor)
      const physH = Math.round(display.bounds.height * display.scaleFactor)
      const phys = toPhysicalRegion({ ...rect, dpr }, physW, physH)
      await window.api.createPreset({
        name,
        display_id: display.id,
        x: phys.x,
        y: phys.y,
        width: phys.width,
        height: phys.height
      })
      await window.api.commitRegion({
        displayId: display.id,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        dpr
      })
    } catch (err) {
      setBusy(false)
      const msg = err instanceof Error ? err.message : '保存预设失败'
      setError(msg.includes('已存在') || msg.includes('UNIQUE') ? '预设名称已存在，请换一个名称' : msg)
    }
  }, [rect, busy, presetName, dpr])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        void cancel()
        return
      }
      if (e.key === 'Enter' && confirmed && rect) {
        e.preventDefault()
        void commit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cancel, commit, confirmed, rect])

  return (
    <div
      className="fixed inset-0 select-none"
      style={{ cursor: confirmed ? (moving ? 'grabbing' : 'default') : 'crosshair' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      onDoubleClick={(e) => {
        if (confirmed && rect && !moving) {
          e.preventDefault()
          void commit()
        }
      }}
    >
      {!liveRect && <div className="absolute inset-0 bg-black/45" />}

      {liveRect && (
        <>
          <div
            className="absolute border-2 border-sky-400 bg-sky-400/5"
            style={{
              left: liveRect.x,
              top: liveRect.y,
              width: liveRect.width,
              height: liveRect.height,
              boxShadow: '0 0 0 99999px rgba(0,0,0,0.45)',
              cursor: confirmed ? (moving ? 'grabbing' : 'grab') : 'crosshair'
            }}
            onPointerDown={confirmed ? onMovePointerDown : undefined}
            onPointerMove={confirmed ? onMovePointerMove : undefined}
            onPointerUp={confirmed ? onMovePointerUp : undefined}
          />
          {physSize && (
            <div
              className="pointer-events-none absolute z-10 rounded bg-sky-500/90 px-2 py-0.5 text-xs font-medium text-white shadow"
              style={{
                left: liveRect.x,
                top: Math.max(0, liveRect.y - 28)
              }}
            >
              {physSize.w} × {physSize.h} px
              {confirmed ? ' · 可拖动' : ''}
            </div>
          )}
        </>
      )}

      {confirmed && rect && (
        <div
          className="absolute z-20 flex w-72 flex-col gap-2 rounded-lg bg-zinc-900/95 p-3 text-sm text-zinc-100 shadow-xl"
          style={{
            left: Math.min(Math.max(0, rect.x), window.innerWidth - 300),
            top: Math.min(rect.y + rect.height + 8, window.innerHeight - 220)
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['x', 'X'],
                ['y', 'Y'],
                ['w', '宽 (px)'],
                ['h', '高 (px)']
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex flex-col gap-0.5 text-xs text-zinc-400">
                {label}
                <input
                  type="number"
                  min={key === 'w' || key === 'h' ? 16 : 0}
                  className="rounded border border-zinc-600 bg-zinc-800 px-2 py-1 text-sm text-zinc-100 outline-none focus:border-sky-400"
                  value={physDraft[key]}
                  onChange={(e) => setPhysDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                  onBlur={() => applyPhysDraft()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      e.stopPropagation()
                      applyPhysDraft()
                    }
                  }}
                />
              </label>
            ))}
          </div>
          <input
            className="rounded border border-zinc-600 bg-zinc-800 px-2 py-1 text-sm outline-none focus:border-sky-400"
            placeholder="预设名称（可选）"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void commit()
              }
            }}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              className="rounded bg-sky-500 px-3 py-1.5 font-medium text-white hover:bg-sky-400 disabled:opacity-50"
              onClick={() => void commit()}
            >
              确定
            </button>
            <button
              type="button"
              disabled={busy}
              className="rounded bg-zinc-700 px-3 py-1.5 hover:bg-zinc-600 disabled:opacity-50"
              onClick={() => void cancel()}
            >
              取消
            </button>
            <button
              type="button"
              disabled={busy}
              className="rounded bg-emerald-600 px-3 py-1.5 hover:bg-emerald-500 disabled:opacity-50"
              onClick={() => void savePreset()}
            >
              保存为预设
            </button>
          </div>
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>
      )}

      {!confirmed && !dragging && (
        <div className="pointer-events-none absolute left-1/2 top-8 -translate-x-1/2 rounded-full bg-black/60 px-4 py-2 text-sm text-white">
          拖拽选择录制区域，松开后可拖动位置或输入宽高 · Esc 取消
        </div>
      )}
    </div>
  )
}
