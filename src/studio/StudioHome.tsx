import { Link } from 'react-router-dom'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, AudioLines, ChevronRight, Clapperboard, Pin, Play, Sparkles } from 'lucide-react'
import { Card, FormError, SelectInput } from '@/components/ui'
import { Skeleton } from '@/components/Skeleton'
import { EmptyState } from '@/components/EmptyState'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization } from '@/features/organizations/queries'
import { track } from '@/lib/analytics'
import { useMyProjects } from '@/features/studio/queries'
import {
  SORT_LABEL,
  attentionLines,
  readPrefs,
  reviewTapesAction,
  roomUrl,
  sortProjects,
  writePrefs,
  type AttentionLine,
  type NextAction,
  type ProjectSummary,
  type SortKey,
} from '@/features/studio/commandCenter'
import { formatDateShort, greeting } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { NewProjectButton } from './StudioLayout'
import { PosterImage } from '@/components/PosterImage'

/**
 * Studio home, from the design: the greeting, the session card, "Your castings"
 * and "Needs your attention".
 *
 * Every number is derived from the organization's own rows — castings, roles and
 * the applications talents actually submitted.
 */
export function StudioHome() {
  const { profile } = useAuth()
  const { isLoading: orgLoading } = useCurrentOrganization(profile?.id)
  const projects = useMyProjects(profile?.id)
  const [prefs, setPrefs] = useState(() => readPrefs(profile?.id))
  useEffect(() => setPrefs(readPrefs(profile?.id)), [profile?.id])
  const [orgFilter, setOrgFilter] = useState('')

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })

  if (orgLoading || projects.isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-24 w-96" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  const all = projects.data ?? []
  const orgs = [...new Set(all.map((item) => item.orgName).filter(Boolean))] as string[]
  const visible = sortProjects(
    all.filter((item) => !orgFilter || item.orgName === orgFilter).filter((item) => item.status !== 'archived'),
    prefs.sort,
    new Set(prefs.pinned),
  )
  const action = reviewTapesAction(visible)
  const attention = attentionLines(visible)
  const toReview = visible.reduce((total, item) => total + item.toReview, 0)
  const callbacks = visible.reduce((total, item) => total + item.callbacks, 0)
  const firstUse = all.length === 0
  const attentionFirst = attention.length > Math.min(visible.length, 5)
  const agenda = visible
    .filter((item) => item.casting.deadline_at && new Date(item.casting.deadline_at) >= new Date())
    .sort((a, b) => (a.casting.deadline_at ?? '').localeCompare(b.casting.deadline_at ?? ''))
    .slice(0, 5)
  const update = (next: Partial<typeof prefs>) => {
    const merged = { ...prefs, ...next }
    setPrefs(merged)
    writePrefs(profile?.id, merged)
  }

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6">
      {/* ── Greeting ── */}
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <span className="text-[13px] text-muted">{today}</span>
          <h1 className="mt-1 font-display text-[2.1rem] font-extrabold leading-[1.02] tracking-[-0.035em] text-ink sm:text-[3.1rem] xl:text-[3.5rem]">
            {greeting()}, {profile?.first_name ?? 'there'}.
          </h1>
          <p className="mt-2 text-[16px] text-muted sm:text-[19px]">
            {attention.length > 0 ? 'Here’s what needs your attention today.' : 'Nothing is waiting on you right now.'}
          </p>
        </div>
        <div className="flex flex-col items-end gap-4">
          <NewProjectButton />
        </div>
      </header>

      {/* L'assistant IA, en haut de la page dès le Q1 : en aperçu jusqu'au Q3 (CHG‑19). */}
      <AssistantPreview />

      {projects.error && <FormError>{errorMessage(projects.error, 'Could not load your projects')}</FormError>}

      <SessionCard loading={false} tapes={toReview} callbacks={callbacks} action={action} firstUse={firstUse} />

      {/* ── Tri, épingles, organisation ── */}
      {!firstUse && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[13px] text-muted">
            Sort by
            <SelectInput aria-label="Sort by" value={prefs.sort} onChange={(event) => update({ sort: event.target.value as SortKey })} className="w-44">
              {(Object.keys(SORT_LABEL) as SortKey[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABEL[key]}
                </option>
              ))}
            </SelectInput>
          </label>
          {orgs.length > 1 && (
            <SelectInput aria-label="Organization" value={orgFilter} onChange={(event) => setOrgFilter(event.target.value)} className="w-52">
              <option value="">All organizations</option>
              {orgs.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectInput>
          )}
        </div>
      )}

      {/* ── Two columns ── */}
      {/* Q1 : la carte la plus chargée passe en grand (Dynamic Sizing, règle simple). */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card className={cn('flex min-w-0 flex-col gap-4', attentionFirst && 'lg:order-2')} data-size={attentionFirst ? 'regular' : 'large'}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-[19px] font-bold text-ink">Your castings</h2>
            <Link
              to="/studio/projects"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-btn px-2 text-[13px] font-semibold text-muted transition-colors hover:bg-ink/5 hover:text-ink"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {visible.length === 0 ? (
            <EmptyState
              compact
              icon={<Clapperboard className="h-5 w-5" />}
              title="No project yet"
              description="Create one and publish its roles: talents see them straight away."
              action={<NewProjectButton className="h-11 px-5 text-[14px]" />}
            />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {visible.slice(0, 5).map((item) => (
                <CastingRow
                  key={item.projectId}
                  item={item}
                  pinned={prefs.pinned.includes(item.projectId)}
                  onPin={() =>
                    update({
                      pinned: prefs.pinned.includes(item.projectId)
                        ? prefs.pinned.filter((id) => id !== item.projectId)
                        : [...prefs.pinned, item.projectId],
                    })
                  }
                />
              ))}
            </ul>
          )}
        </Card>

        <Card className={cn('flex min-w-0 flex-col gap-4', attentionFirst && 'lg:order-1')} data-size={attentionFirst ? 'large' : 'regular'}>
          <h2 className="flex items-center gap-2 whitespace-nowrap font-display text-[17px] font-bold text-ink sm:text-[19px]">
            Needs your attention
            {attention.length > 0 && (
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-signal-no px-1.5 font-mono text-[11px] font-bold text-white">
                {attention.length}
              </span>
            )}
          </h2>
          {firstUse ? (
            <div className="flex flex-col gap-2">
              <Link to="/studio/projects/new" className="rounded-field bg-paper px-4 py-3 text-[14px] font-semibold text-ink hover:bg-line/60">
                Create your first project →
              </Link>
              <Link to="/studio/team" className="rounded-field bg-paper px-4 py-3 text-[14px] font-semibold text-ink hover:bg-line/60">
                Invite your team →
              </Link>
            </div>
          ) : attention.length === 0 ? (
            <EmptyState compact icon={<Sparkles className="h-5 w-5" />} title="Nothing waiting on you" description="New tapes, shortlists and callbacks appear here." />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {attention.slice(0, 8).map((line) => (
                <AttentionRow key={line.id} line={line} />
              ))}
            </ul>
          )}
        </Card>
      </div>

      <PreviewBlocks />
      <IntelligenceLivePreview />

      {/* ── Coming up ── */}
      {agenda.length > 0 && (
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[19px] font-bold text-ink">Coming up</h2>
            <Link to="/studio/calendar" className="inline-flex h-9 items-center rounded-btn px-2 text-[13px] font-semibold text-muted hover:bg-ink/5 hover:text-ink">
              Calendar
            </Link>
          </div>
          <ul className="flex flex-wrap gap-2">
            {agenda.map((item) => (
              <li key={item.projectId}>
                <Link
                  to={roomUrl(item)}
                  className="inline-flex min-h-9 items-center gap-2 rounded-[14px] bg-paper px-3.5 py-1.5 text-[13px] leading-snug text-ink transition-colors hover:bg-line/60"
                >
                  <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-muted">{formatDateShort(item.casting.deadline_at)}</span>
                  Submissions close · {item.casting.project?.title ?? item.casting.title}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

function SessionCard({
  loading,
  tapes,
  callbacks,
  action,
  firstUse,
}: {
  loading: boolean
  tapes: number
  callbacks: number
  action: NextAction
  firstUse: boolean
}) {
  const nothing = tapes === 0 && callbacks === 0

  return (
    <div className="relative overflow-hidden rounded-panel border border-white/70 bg-[#FBFAF7] px-6 py-8 shadow-panel sm:px-9 lg:px-10 lg:py-9">
      {/* brand decoration, as in the design */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-[46%] sm:block">
        <div className="absolute inset-0 opacity-70 blur-3xl">
          <div className="absolute right-[26%] top-[8%] h-40 w-40 rounded-full bg-[#F7D98A]" />
          <div className="absolute right-[10%] top-[38%] h-32 w-32 rounded-full bg-[#F7B3AE]" />
          <div className="absolute bottom-0 right-[34%] h-44 w-44 rounded-full bg-[#AFC6F7]" />
        </div>
        <div className="absolute right-[20%] top-[12%] h-28 w-28 rotate-[12deg] rounded-[1.8rem] bg-gradient-to-br from-[#FFD447] to-[#F6B63C] shadow-[0_22px_50px_-22px_rgba(246,182,60,0.75)]" />
        <div className="absolute right-[7%] top-[36%] h-16 w-16 rotate-[-10deg] rounded-[1.2rem] bg-gradient-to-br from-[#FF6B60] to-[#E0483D] shadow-[0_22px_50px_-24px_rgba(224,72,61,0.7)]" />
        <div className="absolute -bottom-6 right-[26%] h-44 w-44 rotate-[6deg] rounded-[2.4rem] bg-gradient-to-br from-[#5B8DEF] to-[#2563EB] shadow-[0_26px_56px_-26px_rgba(37,99,235,0.7)]" />
        <div className="absolute inset-0 bg-gradient-to-l from-transparent via-[#FBFAF7]/5 to-[#FBFAF7]" />
        <span className="absolute bottom-10 right-6 hidden text-right text-[10px] font-semibold uppercase leading-[1.8] tracking-[0.3em] text-muted lg:block">
          Act
          <br />
          Create
          <br />
          Belong
          <span className="mt-2 block h-[2px] w-6 bg-ink/25" />
        </span>
      </div>

      <div className="relative max-w-2xl">
        <div className="flex items-center gap-3">
          <span className="flex h-13 w-13 items-center justify-center rounded-field bg-ink p-3.5 text-white">
            <AudioLines className="h-full w-full" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-[19px] font-bold text-ink">Your session</h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-signal-good-bg px-2.5 py-0.5 text-[11px] font-semibold text-signal-good">
                <span className="h-1.5 w-1.5 rounded-full bg-signal-good" />
                Live
              </span>
            </div>
            <p className="text-[14px] text-muted">
              Computed from your castings — no estimates, no placeholders.
            </p>
          </div>
        </div>

        {loading ? (
          <Skeleton className="mt-6 h-16 w-full max-w-lg" />
        ) : (
          <p className="mt-7 font-display text-[1.45rem] font-semibold leading-[1.25] tracking-[-0.015em] text-ink sm:text-[1.9rem] lg:text-[2.15rem]">
            {nothing ? (
              <>{firstUse ? 'Welcome. Create your first project, then invite your team.' : 'No tape to review right now.'}</>
            ) : (
              <>
                You have <span className="font-extrabold">{tapes} tape{tapes === 1 ? '' : 's'}</span> to
                review
                {callbacks > 0 && (
                  <>
                    {' '}
                    and <span className="font-extrabold">{callbacks} callback{callbacks === 1 ? '' : 's'}</span>{' '}
                    waiting
                  </>
                )}
                .
              </>
            )}
          </p>
        )}

        <div className="mt-7 flex flex-wrap items-center gap-2.5">
          <Link
            to={action.href}
            onClick={() => track('command_center_item_opened', { item: 'review_tapes', action: action.kind })}
            className="inline-flex h-12 items-center gap-2 rounded-field bg-ink px-5 text-[14px] font-bold text-white transition-colors hover:bg-ink/90"
          >
            <Play className="h-4 w-4" />
            {action.label}
          </Link>
        </div>
      </div>
    </div>
  )
}

const DOT_TONE: Record<'red' | 'blue' | 'gold' | 'grey', string> = {
  red: 'bg-signal-no',
  blue: 'bg-link',
  gold: 'bg-gold',
  grey: 'bg-line',
}

function CastingRow({ item, pinned, onPin }: { item: ProjectSummary; pinned: boolean; onPin: () => void }) {
  const { casting } = item
  const tone: keyof typeof DOT_TONE = item.newCount > 0 ? 'red' : item.status === 'casting' ? 'blue' : 'grey'
  return (
    <li className="flex items-center gap-2 py-3 first:pt-0">
      <Link
        to={item.status === 'draft' ? `/studio/projects/${item.projectId}/open` : roomUrl(item)}
        onClick={() => track('command_center_item_opened', { item: 'casting', project_id: item.projectId })}
        className="group flex min-w-0 flex-1 items-center gap-4"
      >
        <span className="h-11 w-11 shrink-0 overflow-hidden rounded-btn bg-line">
          {casting.project?.poster_url && <PosterImage src={casting.project.poster_url} />}
        </span>
        <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT_TONE[tone])} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-ink">{casting.project?.title ?? casting.title}</span>
          <span className="block truncate text-[13px] text-muted">
            {[item.orgName, casting.project?.production_type].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={cn('block font-display text-[15px] font-extrabold', item.toReview > 0 ? 'text-signal-no' : 'text-muted')}>
            {item.toReview}
          </span>
          <span className="block text-[12px] text-muted">to review</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
      </Link>
      <button
        type="button"
        onClick={onPin}
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${casting.project?.title ?? ''}` : `Pin ${casting.project?.title ?? ''}`}
        className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-ink/5', pinned ? 'text-ink' : 'text-muted/60')}
      >
        <Pin className={cn('h-4 w-4', pinned && 'fill-current')} />
      </button>
    </li>
  )
}

function AttentionRow({ line }: { line: AttentionLine }) {
  return (
    <li>
      <Link
        to={line.href}
        onClick={() => track('command_center_item_opened', { item: 'attention', line: line.id.split('-')[0] })}
        className="group flex items-center gap-4 py-3 first:pt-0"
      >
        <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT_TONE[line.tone])} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-ink">{line.title}</span>
          <span className="block truncate text-[13px] text-muted">{[line.project, line.orgName].filter(Boolean).join(' · ')}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  )
}

/**
 * CHG‑19 : l'intelligence à venir, montrée dès le Q1 mais grisée, avec un
 * exemple visiblement fictif et son trimestre. Rien n'est cliquable.
 */
function PreviewBadge({ quarter }: { quarter: 'Q2' | 'Q3' }) {
  return (
    <span className="rounded-full border border-dashed border-line px-2.5 py-0.5 text-[11px] font-semibold text-muted">
      Preview · coming in {quarter}
    </span>
  )
}

const QUICK_ACTIONS = ['Prepare my session', 'Summarize new tapes', 'Compare my shortlist', 'Draft callback notes', 'Find similar talents']

/** Un exemple fictif ne doit jamais passer pour une vraie donnée : il le dit. */
function Example({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 text-[14px] text-muted">
      <span className="mr-1.5 rounded bg-line px-1.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wide">Example</span>
      {children}
    </p>
  )
}

function AssistantPreview() {
  return (
    <section aria-label="AI assistant (preview)" aria-disabled className="pointer-events-none select-none rounded-card border border-dashed border-line bg-card/60 p-5 opacity-70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[15px] font-bold text-ink">
          <Sparkles className="h-4 w-4" /> AI assistant
        </span>
        <PreviewBadge quarter="Q3" />
      </div>
      <p className="mt-3 rounded-field border border-line bg-paper px-4 py-3 text-[15px] text-muted">What can I do for you today?</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {QUICK_ACTIONS.map((label) => (
          <li key={label} className="rounded-full border border-line px-3 py-1.5 text-[13px] font-semibold text-muted">
            {label}
            {label === 'Prepare my session' && <span className="ml-1.5 text-[11px] font-normal">· coming soon</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

function PreviewBlocks() {
  return (
    <div className="grid gap-5 md:grid-cols-2" aria-disabled>
      <section aria-label="Team Feedback (preview)" className="pointer-events-none select-none rounded-card border border-dashed border-line bg-card/60 p-5 opacity-70">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[17px] font-bold text-ink">Team Feedback</h2>
          <PreviewBadge quarter="Q2" />
        </div>
        <Example>Sample Reviewer and Sample Decider disagree on Sample Talent for Sample Role.</Example>
      </section>
      <section aria-label="Smart Notifications (preview)" className="pointer-events-none select-none rounded-card border border-dashed border-line bg-card/60 p-5 opacity-70">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[17px] font-bold text-ink">Smart Notifications</h2>
          <PreviewBadge quarter="Q2" />
        </div>
        <Example>Sample Project closes in 2 days and 5 sample tapes are still waiting.</Example>
      </section>
    </div>
  )
}

/** Intelligence Live : dépend du Talent Graph et de l'Intelligence Feed, donc Q3 (Rules, Phasing). */
function IntelligenceLivePreview() {
  return (
    <section aria-label="Intelligence Live (preview)" aria-disabled className="pointer-events-none select-none rounded-card border border-dashed border-line bg-card/60 p-5 opacity-70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-[17px] font-bold text-ink">
          <Sparkles className="h-4 w-4" /> Intelligence Live
        </h2>
        <span className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold text-muted">See the engine</span>
          <PreviewBadge quarter="Q3" />
        </span>
      </div>
      <Example>3 sample talents your team already knows applied to Sample Role; 2 sample newcomers were surfaced by Discovery.</Example>
    </section>
  )
}
