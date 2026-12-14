import { useState } from 'react'
import { ChevronDown, MoreHorizontal, Play, Undo2 } from 'lucide-react'
import { Avatar } from '@/components/ui'
import type { ProjectAccess } from '@/lib/access'
import { APPLICATION_STATUS_LABEL, candidateStatus, type CandidateStatus } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { ApplicationStatus } from '@/types/database'
import { CommentBubble, StatusViews, TeamInitials, type TeamRating } from './AuditionMeta'
import { callsFor, canDrop, canRevert } from './decisions'
import type { QueueItem } from './sort'

const COLUMNS: { status: CandidateStatus; tone: string }[] = [
  { status: 'submitted', tone: 'bg-paper' },
  { status: 'under_review', tone: 'bg-signal-maybe/5' },
  { status: 'shortlisted', tone: 'bg-signal-good-bg/60' },
  { status: 'callback', tone: 'bg-link/5' },
  { status: 'cast', tone: 'bg-gold/10' },
  { status: 'not_selected', tone: 'bg-line/30' },
]

/**
 * The Casting Room, Board view (Production Spec, PF4 #8–10): the same
 * filtered auditions grouped by status. A card is dragged to Shortlisted,
 * Callback, Cast or Passed as the permissions matrix allows; New and In review
 * accept no drop. Passed is folded; a card taken back returns to In review.
 * « … » → « Move to… » does the same without a mouse.
 */
export function BoardView({
  items,
  access,
  ratingsOf,
  viewsOf,
  commentsOf,
  busy,
  onMove,
  onRevert,
  onOpen,
  onComments,
}: {
  items: QueueItem[]
  access: ProjectAccess | null | undefined
  /** Null in Solo. */
  ratingsOf: (item: QueueItem) => TeamRating[] | null
  viewsOf: (item: QueueItem) => number
  commentsOf: (item: QueueItem) => number
  busy: boolean
  onMove: (item: QueueItem, to: ApplicationStatus) => void
  onRevert: (item: QueueItem) => void
  onOpen: (item: QueueItem) => void
  onComments: (item: QueueItem) => void
}) {
  const [dragging, setDragging] = useState<QueueItem | null>(null)
  const [over, setOver] = useState<CandidateStatus | null>(null)
  const [passedOpen, setPassedOpen] = useState(false)

  const grouped = new Map<CandidateStatus, QueueItem[]>(COLUMNS.map((column) => [column.status, []]))
  for (const item of items) {
    const status = candidateStatus(item.status)
    if (status) grouped.get(status)?.push(item)
  }

  return (
    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3" role="list" aria-label="Board">
      {COLUMNS.map(({ status, tone }) => {
        const cards = grouped.get(status) ?? []
        const folded = status === 'not_selected' && !passedOpen
        const accepts = dragging ? canDrop(dragging.status, status, access) : false
        return (
          <section
            key={status}
            role="listitem"
            aria-label={`${APPLICATION_STATUS_LABEL[status]}, ${cards.length}`}
            onDragOver={(event) => {
              if (!accepts) return
              event.preventDefault()
              setOver(status)
            }}
            onDragLeave={() => setOver((current) => (current === status ? null : current))}
            onDrop={(event) => {
              event.preventDefault()
              setOver(null)
              if (dragging && accepts) onMove(dragging, status)
              setDragging(null)
            }}
            className={cn(
              'flex w-[272px] shrink-0 flex-col rounded-card border border-line p-2.5 transition-colors',
              tone,
              folded && 'w-[180px]',
              dragging && (accepts ? 'border-ink/40' : 'opacity-60'),
              over === status && 'border-ink ring-2 ring-ink/20',
            )}
          >
            <header className="flex items-center justify-between gap-2 px-1 pb-2">
              <h3 className="text-[13px] font-bold text-ink">
                {APPLICATION_STATUS_LABEL[status]} <span className="font-semibold text-muted tabular-nums">{cards.length}</span>
              </h3>
              {status === 'not_selected' && (
                <button
                  type="button"
                  onClick={() => setPassedOpen((open) => !open)}
                  aria-expanded={passedOpen}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted hover:text-ink"
                >
                  {passedOpen ? 'Fold' : 'Open'}
                  <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', passedOpen && 'rotate-180')} />
                </button>
              )}
            </header>
            {!folded && (
              <ul className="flex flex-col gap-2">
                {cards.map((item) => (
                  <BoardCard
                    key={item.application_id}
                    item={item}
                    access={access}
                    ratings={ratingsOf(item)}
                    views={viewsOf(item)}
                    comments={commentsOf(item)}
                    busy={busy}
                    onDragStart={() => setDragging(item)}
                    onDragEnd={() => {
                      setDragging(null)
                      setOver(null)
                    }}
                    onMove={(to) => onMove(item, to)}
                    onRevert={() => onRevert(item)}
                    onOpen={() => onOpen(item)}
                    onComments={() => onComments(item)}
                  />
                ))}
                {cards.length === 0 && <li className="px-1 py-3 text-[12px] text-muted">No audition</li>}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function BoardCard({
  item,
  access,
  ratings,
  views,
  comments,
  busy,
  onDragStart,
  onDragEnd,
  onMove,
  onRevert,
  onOpen,
  onComments,
}: {
  item: QueueItem
  access: ProjectAccess | null | undefined
  ratings: TeamRating[] | null
  views: number
  comments: number
  busy: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onMove: (to: ApplicationStatus) => void
  onRevert: () => void
  onOpen: () => void
  onComments: () => void
}) {
  const [menu, setMenu] = useState(false)
  const calls = callsFor(item.status, access)
  const revert = canRevert(item.status, access)
  const draggable = calls.length > 0 && !busy

  return (
    <li
      draggable={draggable}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', item.application_id)
        onDragStart()
      }}
      onDragEnd={onDragEnd}
      id={`audition-${item.application_id}`}
      className={cn('rounded-[14px] border border-line bg-card p-2.5 shadow-card', draggable && 'cursor-grab active:cursor-grabbing')}
    >
      <div className="flex items-start gap-2">
        <Avatar src={item.avatar_url ?? undefined} name={item.name} size="sm" />
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[11px] font-semibold uppercase tracking-label text-muted">{item.role_name}</span>
          <span className="block truncate text-[13.5px] font-bold text-ink hover:underline">{item.name}</span>
        </button>
        {(calls.length > 0 || revert) && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenu((open) => !open)}
              aria-label={`Move ${item.name} to…`}
              aria-expanded={menu}
              className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-paper hover:text-ink"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 top-8 z-20 w-44 rounded-btn border border-line bg-card p-1 shadow-panel">
                <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-label text-muted">Move to…</p>
                {calls.map((call) => (
                  <button
                    key={call.status}
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setMenu(false)
                      onMove(call.status)
                    }}
                    className="block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] font-semibold text-ink hover:bg-paper"
                  >
                    {APPLICATION_STATUS_LABEL[call.status]}
                  </button>
                ))}
                {revert && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setMenu(false)
                      onRevert()
                    }}
                    className="flex w-full items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-left text-[13px] font-semibold text-ink hover:bg-paper"
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Back to In review
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="mt-2">
        <StatusViews status={item.status} views={views} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {ratings && <TeamInitials ratings={ratings} />}
        <CommentBubble count={comments} onOpen={onComments} />
        <span className="flex-1" />
        {item.status === 'not_selected' && revert ? (
          <button
            type="button"
            disabled={busy}
            onClick={onRevert}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-line px-2.5 text-[11.5px] font-semibold text-ink hover:border-ink/30 disabled:opacity-50"
          >
            <Undo2 className="h-3 w-3" /> Take back
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex h-7 items-center gap-1 rounded-full bg-ink px-2.5 text-[11.5px] font-semibold text-white hover:bg-ink/85"
          >
            <Play className="h-3 w-3 fill-current" /> Watch
          </button>
        )}
      </div>
    </li>
  )
}
