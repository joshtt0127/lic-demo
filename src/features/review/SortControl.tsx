import { useState } from 'react'
import { ArrowDown, ArrowDownUp, CalendarClock, ChevronDown, Compass, SortAsc, Sparkles } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { SortDir, SortMode } from './sort'

/** One selector, four orders (Production Spec, S‑14). The role is a filter chip, not a sort. */
const MODES: Record<SortMode, { label: string; icon: typeof Sparkles; explain: (dir: SortDir) => string }> = {
  intelligence: {
    label: 'Intelligence Feed',
    icon: Sparkles,
    explain: () => 'Lit by memory: the strongest signals rise first.',
  },
  discovery: {
    label: 'Discovery',
    icon: Compass,
    explain: () => 'A system that remembers must also discover.',
  },
  date: {
    label: 'Submission Date',
    icon: CalendarClock,
    explain: () => '',
  },
  name: {
    label: 'Actor Name',
    icon: SortAsc,
    explain: () => '',
  },
}

export function SortControl({
  sort,
  dir,
  onSort,
  onFlip,
}: {
  sort: SortMode
  dir: SortDir
  onSort: (mode: SortMode) => void
  onFlip: () => void
}) {
  const [how, setHow] = useState(false)
  const order: SortMode[] = ['intelligence', 'discovery', 'date', 'name']
  const current = MODES[sort]
  const Icon = current.icon

  return (
    <div>
      <p className="text-label font-semibold uppercase tracking-label text-muted">Sort auditions by</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Sort auditions by" className="flex flex-wrap gap-2">
          {order.map((mode) => {
            const active = sort === mode
            const feed = mode === 'intelligence' || mode === 'discovery'
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSort(mode)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13.5px] font-semibold transition-all',
                  active
                    ? feed
                      ? 'border-ink bg-ink text-white shadow-[0_6px_18px_-6px_rgba(37,99,235,0.55)]'
                      : 'border-ink bg-ink text-white'
                    : 'border-line bg-card text-ink hover:border-ink/30',
                )}
              >
                {feed && <Sparkles className={cn('h-3.5 w-3.5', active ? 'text-gold' : 'text-link')} aria-hidden />}
                {MODES[mode].label}
              </button>
            )
          })}
        </div>
        {(sort === 'date' || sort === 'name') && (
          <button
            type="button"
            onClick={onFlip}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-2 text-[12.5px] font-semibold text-ink hover:border-ink/30"
            aria-label="Reverse the order"
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            {sort === 'date' ? (dir === 'desc' ? 'Newest first' : 'Oldest first') : dir === 'asc' ? 'A → Z' : 'Z → A'}
          </button>
        )}
        <span className="text-[12.5px] italic text-muted">Judgment stays human. Intelligence guides the eye.</span>
      </div>

      {/* Rules : la ligne du tri, puis sous les tris ✨ la phrase du moteur et « How it works ». */}
      {(sort === 'intelligence' || sort === 'discovery') && (
        <div className="mt-3 flex flex-col gap-1">
          <p className="flex items-start gap-2 text-[13.5px] leading-snug text-ink">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-link" aria-hidden />
            <span>{current.explain(dir)}</span>
          </p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
            <span>Intelligence Feed™ — Prioritizes submissions with the strongest contextual signals for this casting.</span>
            <button
              type="button"
              onClick={() => setHow((open) => !open)}
              aria-expanded={how}
              className="inline-flex items-center gap-1 font-semibold text-link hover:underline"
            >
              How it works <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', how && 'rotate-180')} />
            </button>
          </p>
        </div>
      )}

      {(sort === 'intelligence' || sort === 'discovery') && how && <HowItWorks />}
    </div>
  )
}

/** Talent Graph × Production Graph + Current Casting Context → Intelligence Feed → The Casting Room. */
function HowItWorks() {
  const step = (title: string, text: string, highlight = false) => (
    <div className={cn('rounded-[16px] px-4 py-3 text-center', highlight ? 'border border-ink bg-ink text-white' : 'border border-line bg-paper')}>
      <p className={cn('flex items-center justify-center gap-1.5 text-[14px] font-bold', highlight ? 'text-white' : 'text-ink')}>
        {highlight && <Sparkles className="h-3.5 w-3.5 text-gold" aria-hidden />}
        {title}
      </p>
      <p className={cn('mt-0.5 text-[12.5px]', highlight ? 'text-white/70' : 'text-muted')}>{text}</p>
    </div>
  )
  const arrow = (symbol: 'plus' | 'down') => (
    <span className="flex justify-center py-1 text-muted" aria-hidden>
      {symbol === 'plus' ? <span className="text-[15px] font-semibold">+</span> : <ArrowDown className="h-4 w-4" />}
    </span>
  )
  return (
    <div className="mt-4 grid gap-5 rounded-card border border-line bg-card p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:p-5">
      <div>
        {step('Talent Graph × Production Graph', 'Persistent talent signals + observed production decisions')}
        {arrow('plus')}
        {step('Current Casting Context', 'This project, this role, this casting intent')}
        {arrow('down')}
        {step('Intelligence Feed', 'Contextual audition prioritization', true)}
        {arrow('down')}
        {step('The Casting Room', 'Your team watches, rates and decides.')}
      </div>
      <ul className="flex flex-col justify-center gap-4 text-[13.5px] leading-snug">
        {[
          ['It prioritizes attention. It does not automate judgment.', 'Every audition stays in the list: Intelligence Feed and Discovery together cover all of them.'],
          ['Prioritized is not “best”.', 'A talent shortlisted on another production is not the best candidate here. Relevance always depends on this casting.'],
          ['Every position is explained.', 'Open “Full review, notes & AI read” in the player: the signal, what supports it, and where the information comes from.'],
          ['A pass is not a failure.', 'Talent your team noted on a past casting can surface earlier — with your team’s own words.'],
          ['Discovery by design.', 'Talents your team has never rated get their own sort. A lack of prior data is never read as a lack of potential.'],
        ].map(([title, text]) => (
          <li key={title}>
            <p className="font-semibold text-ink">{title}</p>
            <p className="text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}
