import { Columns3, LayoutGrid, List } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { ReviewView } from './viewMode'

/** View: List · Grid · Board (Production Spec, S‑14). Independent of the sort. */
export function ViewToggle({ view, onView }: { view: ReviewView; onView: (view: ReviewView) => void }) {
  return (
    <div>
      <p className="text-label font-semibold uppercase tracking-label text-muted">View</p>
      <div role="radiogroup" aria-label="View" className="mt-2 inline-flex rounded-full border border-line bg-paper p-0.5">
        {(
          [
            ['list', 'List', List],
            ['grid', 'Grid', LayoutGrid],
            ['board', 'Board', Columns3],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={view === key}
            onClick={() => onView(key)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors',
              view === key ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink',
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
