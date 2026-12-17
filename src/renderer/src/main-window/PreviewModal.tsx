import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

type Props = {
  recordingId: string
  title: string
  onClose: () => void
}

export function PreviewModal({ recordingId, title, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-6"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <h3 className="truncate text-sm font-medium text-white">{title}</h3>
          <button
            type="button"
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            onClick={onClose}
            aria-label="关闭预览"
          >
            <X size={18} />
          </button>
        </div>
        <div className="bg-black">
          <video
            ref={videoRef}
            className="max-h-[70vh] w-full"
            src={`recording://record/${recordingId}`}
            controls
            autoPlay
          />
        </div>
      </div>
    </div>
  )
}
