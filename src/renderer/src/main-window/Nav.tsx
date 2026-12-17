import { Clock3, LayoutTemplate, Settings, Video } from 'lucide-react'

export type TabId = 'record' | 'history' | 'presets' | 'settings'

const TABS: { id: TabId; label: string; icon: typeof Video }[] = [
  { id: 'record', label: '录制', icon: Video },
  { id: 'history', label: '历史', icon: Clock3 },
  { id: 'presets', label: '区域预设', icon: LayoutTemplate },
  { id: 'settings', label: '设置', icon: Settings }
]

type Props = {
  active: TabId
  onChange: (tab: TabId) => void
}

export function Nav({ active, onChange }: Props) {
  return (
    <nav className="flex shrink-0 flex-col gap-1 border-r border-slate-200 bg-slate-50 px-2 py-3">
      {TABS.map(({ id, label, icon: Icon }) => {
        const selected = active === id
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors ${
              selected
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
