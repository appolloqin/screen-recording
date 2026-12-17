import { Pause, Play, Square, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { RecordingSession, type SessionStatus } from './session'

const dragRegion = { WebkitAppRegion: 'drag' } as CSSProperties
const noDragRegion = { WebkitAppRegion: 'no-drag' } as CSSProperties

function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`
  return `${pad(m)}:${pad(s)}`
}

export function BarApp() {
  const [status, setStatus] = useState<SessionStatus>('countdown')
  const [countdown, setCountdown] = useState<number | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [tip, setTip] = useState<string | null>(null)
  const sessionRef = useRef<RecordingSession | null>(null)

  useEffect(() => {
    const session = new RecordingSession({
      onStatus: setStatus,
      onCountdown: setCountdown,
      onElapsed: setElapsedMs,
      onWarning: (message) => {
        setTip(message)
        window.setTimeout(() => setTip((t) => (t === message ? null : t)), 4000)
      },
      onError: (message) => setTip(message)
    })
    sessionRef.current = session
    void session.start()
    return () => {
      session.dispose()
      sessionRef.current = null
    }
  }, [])

  const isCountdown = status === 'countdown' || status === 'starting'
  const isPaused = status === 'paused'
  const canPause = status === 'recording'
  const canResume = status === 'paused'
  const canStop = status === 'recording' || status === 'paused'
  const canCancel = status === 'countdown' || status === 'starting'

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-transparent p-1">
      <div
        className="relative flex max-w-full items-center gap-3 rounded-full border border-zinc-700/80 bg-zinc-900/95 px-4 py-2 text-zinc-100 shadow-lg"
        style={dragRegion}
      >
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            isPaused ? 'bg-amber-400' : status === 'recording' ? 'animate-pulse bg-rose-500' : 'bg-zinc-500'
          }`}
        />

        <div className="min-w-[4.5rem] text-center font-mono text-sm tabular-nums">
          {tip ? (
            <span className="block max-w-[9rem] truncate text-xs text-amber-300" title={tip}>
              {tip}
            </span>
          ) : isCountdown && countdown != null && countdown > 0 ? (
            `${countdown}`
          ) : isCountdown ? (
            '准备中…'
          ) : (
            formatElapsed(elapsedMs)
          )}
        </div>

        <div className="flex items-center gap-1" style={noDragRegion}>
          {canCancel && (
            <IconButton title="取消" onClick={() => void sessionRef.current?.requestControl('cancel')}>
              <X size={16} />
            </IconButton>
          )}
          {canPause && (
            <IconButton title="暂停" onClick={() => void sessionRef.current?.requestControl('pause')}>
              <Pause size={16} />
            </IconButton>
          )}
          {canResume && (
            <IconButton title="继续" onClick={() => void sessionRef.current?.requestControl('resume')}>
              <Play size={16} />
            </IconButton>
          )}
          {canStop && (
            <IconButton title="停止" danger onClick={() => void sessionRef.current?.requestControl('stop')}>
              <Square size={14} fill="currentColor" />
            </IconButton>
          )}
        </div>
      </div>
    </div>
  )
}

function IconButton({
  children,
  onClick,
  title,
  danger
}: {
  children: ReactNode
  onClick: () => void
  title: string
  danger?: boolean
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
        danger ? 'bg-rose-600 hover:bg-rose-500' : 'bg-zinc-700 hover:bg-zinc-600'
      }`}
    >
      {children}
    </button>
  )
}
