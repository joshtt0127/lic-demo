import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Clapperboard, FolderOpen, Search, X } from 'lucide-react'
import { Avatar } from '@/components/ui'
import { useMyProjects } from '@/features/studio/queries'
import { useAuth } from '@/features/auth/AuthProvider'
import { searchTalentsByName } from '@/data/repositories/talentInvites'
import { cn } from '@/lib/cn'

/**
 * La recherche globale du top bar (CHG‑11) : un talent par son nom ouvre son
 * profil (S‑24, d'où « Invite to a role »), un projet ouvre sa Casting Room.
 * Elle remplace le Talent Recruiter. Un rôle ouvre la Casting Room filtrée
 * sur lui. Sur téléphone, une icône l'ouvre en plein écran.
 */
export function GlobalSearch(_props: { orgId?: string | undefined }) {
  const { profile } = useAuth()
  const [phoneOpen, setPhoneOpen] = useState(false)
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const box = useRef<HTMLFormElement>(null)
  const term = query.trim()

  const talents = useQuery({
    queryKey: ['global-search-talents', term],
    queryFn: () => searchTalentsByName(term),
    enabled: term.length >= 2,
    staleTime: 30_000,
  })
  // Tous mes projets, toutes organisations confondues (Member ou Guest).
  const mine = useMyProjects(profile?.id)
  const needle = term.toLowerCase()
  const projectHits = term.length >= 2
    ? (mine.data ?? []).filter((summary) => (summary.casting.project?.title ?? '').toLowerCase().includes(needle)).slice(0, 4)
    : []
  const roleHits = term.length >= 2
    ? (mine.data ?? [])
        .flatMap((summary) => summary.casting.roles.map((role) => ({ role, summary })))
        .filter(({ role }) => role.name.toLowerCase().includes(needle))
        .slice(0, 4)
    : []
  const talentHits = (talents.data ?? []).slice(0, 6)
  const hits = [
    ...talentHits.map((talent) => ({
      key: `t-${talent.profileId}`,
      label: talent.name,
      hint: 'Talent',
      avatar: talent.avatarUrl,
      to: `/studio/talent/${talent.profileId}`,
    })),
    ...projectHits.map((summary) => ({
      key: `p-${summary.projectId}`,
      label: summary.casting.project?.title ?? 'Project',
      hint: 'Project',
      avatar: undefined as string | null | undefined,
      to: `/studio/projects/${summary.projectId}/open`,
    })),
    ...roleHits.map(({ role, summary }) => ({
      key: `r-${role.id}`,
      label: role.name,
      hint: `Role · ${summary.casting.project?.title ?? ''}`,
      avatar: undefined as string | null | undefined,
      to: `/studio/casting/${summary.casting.id}/review?role=${role.id}`,
    })),
  ]

  useEffect(() => setCursor(0), [term])
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  function go(to: string) {
    setOpen(false)
    setPhoneOpen(false)
    setQuery('')
    navigate(to)
  }

  return (
    <>
    <button
      type="button"
      onClick={() => {
        setPhoneOpen(true)
        setOpen(true)
      }}
      aria-label="Search"
      className="ml-auto flex h-10 w-10 items-center justify-center rounded-btn text-ink hover:bg-ink/5 sm:hidden"
    >
      <Search className="h-5 w-5" />
    </button>
    <form
      ref={box}
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        const hit = hits[cursor]
        if (hit) go(hit.to)
      }}
      className={cn(
        'relative mx-auto h-12 w-full min-w-0 max-w-[840px] items-center sm:flex',
        phoneOpen ? 'fixed inset-x-3 top-3 z-50 flex w-auto' : 'hidden',
      )}
    >
      <Search className="pointer-events-none absolute left-4 h-[18px] w-[18px] text-muted" />
      <input
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setCursor((value) => Math.min(value + 1, Math.max(hits.length - 1, 0)))
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setCursor((value) => Math.max(value - 1, 0))
          } else if (event.key === 'Escape') {
            setOpen(false)
          }
        }}
        placeholder="Search for talent, project, role…"
        aria-label="Search talent"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && term.length >= 2}
        aria-controls="global-search-results"
        className="h-12 w-full rounded-field border border-line bg-card pl-12 pr-4 text-[15px] text-ink outline-none transition-colors placeholder:text-muted hover:border-ink/20 focus:border-ink/30"
      />
      {open && term.length >= 2 && (
        <div
          id="global-search-results"
          className="absolute left-0 right-0 top-[52px] z-40 overflow-hidden rounded-card border border-line bg-card shadow-card-hover"
        >
          {hits.length === 0 ? (
            <p className="px-4 py-3 text-[14px] text-muted">
              {talents.isFetching || mine.isLoading
                ? 'Searching…'
                : talents.isError || mine.error
                  ? 'Search is unavailable right now. Try again in a moment.'
                  : `Nothing matches « ${term} »`}
            </p>
          ) : (
            <ul role="listbox" aria-label="Search results">
              {hits.map((hit, index) => (
                <li key={hit.key} role="option" aria-selected={index === cursor}>
                  <button
                    type="button"
                    onMouseEnter={() => setCursor(index)}
                    onClick={() => go(hit.to)}
                    className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-left', index === cursor && 'bg-paper')}
                  >
                    {hit.hint === 'Talent' ? (
                      <Avatar src={hit.avatar ?? undefined} name={hit.label} size="sm" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-paper text-muted">
                        {hit.key.startsWith('r-') ? <Clapperboard className="h-4 w-4" /> : <FolderOpen className="h-4 w-4" />}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{hit.label}</span>
                    <span className="max-w-[45%] truncate text-[12px] text-muted">{hit.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {phoneOpen && (
        <button
          type="button"
          onClick={() => {
            setPhoneOpen(false)
            setOpen(false)
          }}
          aria-label="Close search"
          className="ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-btn bg-card text-ink sm:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </form>
    {phoneOpen && <div className="fixed inset-0 z-40 bg-ink/30 sm:hidden" aria-hidden onClick={() => setPhoneOpen(false)} />}
    </>
  )
}
