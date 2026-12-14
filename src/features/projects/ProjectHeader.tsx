import { Link, NavLink } from 'react-router-dom'
import { ArrowLeft, Film, LayoutGrid } from 'lucide-react'
import { cn } from '@/lib/cn'

/**
 * The casting header shared by every project screen (Production Spec, S‑14
 * to S‑19): « Back to My Projects », thumbnail, title, then the tabs. One
 * casting per project, so the project and its casting read as one place.
 */
export function ProjectHeader({
  castingId,
  projectId,
  title,
  posterUrl,
  subtitle,
}: {
  castingId: string
  projectId: string
  title: string
  posterUrl?: string | null
  subtitle?: string | null
}) {
  const tabs = [
    { to: `/studio/casting/${castingId}/review`, label: 'Casting Room' },
    { to: `/studio/casting/${castingId}`, label: 'Overview', end: true },
  ]
  return (
    <div className="flex flex-col gap-3">
      <Link
        to="/studio/projects"
        className="-ml-2 inline-flex h-9 w-fit items-center gap-1.5 rounded-btn px-2 text-sm font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to My Projects
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-ink/5">
          {posterUrl ? <img src={posterUrl} alt="" className="h-full w-full object-cover" /> : <Film className="h-5 w-5 text-muted" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[1.15rem] font-extrabold text-ink">{title}</p>
          {subtitle && <p className="truncate text-[13px] text-muted">{subtitle}</p>}
        </div>
        <Link
          to={`/studio/projects/${projectId}/wall`}
          className="inline-flex h-9 items-center gap-1.5 rounded-btn border border-line bg-card px-3 text-[13px] font-semibold text-ink hover:border-ink/30"
        >
          <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> The Wall
        </Link>
      </div>
      <nav aria-label="Project" className="flex gap-1 border-b border-line">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                '-mb-px border-b-2 px-3 py-2 text-[13.5px] font-semibold transition-colors',
                isActive ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
