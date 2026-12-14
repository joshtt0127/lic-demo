import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { FolderOpen, Search } from 'lucide-react'
import { Avatar } from '@/components/ui'
import { useOrgProjects } from '@/features/studio/queries'
import { searchTalentsByName } from '@/data/repositories/talentInvites'
import { cn } from '@/lib/cn'

/**
 * La recherche globale du top bar (CHG‑11) : un talent par son nom ouvre son
 * profil (S‑24, d'où « Invite to a role »), un projet ouvre sa Casting Room.
 * Elle remplace le Talent Recruiter.
 */
export function GlobalSearch({ orgId }: { orgId: string | undefined }) {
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
  const projects = useOrgProjects(orgId)

  const projectHits = term.length >= 2
    ? (projects.data ?? []).filter((project) => project.title.toLowerCase().includes(term.toLowerCase())).slice(0, 4)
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
    ...projectHits.map((project) => ({
      key: `p-${project.id}`,
      label: project.title,
      hint: 'Project',
      avatar: undefined as string | null | undefined,
      to: `/studio/projects/${project.id}/open`,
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
    setQuery('')
    navigate(to)
  }

  return (
    <form
      ref={box}
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        const hit = hits[cursor]
        if (hit) go(hit.to)
      }}
      className="relative mx-auto hidden h-12 w-full min-w-0 max-w-[840px] items-center sm:flex"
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
              {talents.isFetching ? 'Searching…' : `Nothing matches « ${term} »`}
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
                        <FolderOpen className="h-4 w-4" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">{hit.label}</span>
                    <span className="text-[12px] text-muted">{hit.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  )
}
