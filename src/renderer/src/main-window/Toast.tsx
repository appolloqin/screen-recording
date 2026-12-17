import { useEffect } from 'react'
import { X } from 'lucide-react'

export type ToastItem = {
  id: number
  message: string
  tone?: 'info' | 'error' | 'success'
}

type Props = {
  items: ToastItem[]
  onDismiss: (id: number) => void
}

export function ToastStack({ items, onDismiss }: Props) {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
      {items.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  )
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const t = window.setTimeout(() => onDismiss(item.id), 4000)
    return () => window.clearTimeout(t)
  }, [item.id, onDismiss])

  const tone =
    item.tone === 'error'
      ? 'border-red-200 bg-red-50 text-red-900'
      : item.tone === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
        : 'border-slate-200 bg-white text-slate-800'

  return (
    <div
      className={`pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2 shadow-md ${tone}`}
    >
      <p className="flex-1 text-sm leading-5">{item.message}</p>
      <button
        type="button"
        className="rounded p-0.5 text-slate-400 hover:bg-black/5 hover:text-slate-600"
        onClick={() => onDismiss(item.id)}
        aria-label="关闭"
      >
        <X size={14} />
      </button>
    </div>
  )
}
