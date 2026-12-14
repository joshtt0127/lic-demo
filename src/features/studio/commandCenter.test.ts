import { describe, expect, it } from 'vitest'
import { attentionLines, reviewTapesAction, sortProjects, summarize, type ProjectSummary } from './commandCenter'
import type { CastingWithProject } from '@/data/repositories/castings'
import type { CandidateViewRow } from '@/types/database'

function casting(id: string, status = 'casting', deadline: string | null = null): CastingWithProject {
  return {
    id: `c-${id}`,
    project_id: id,
    title: `Project ${id}`,
    deadline_at: deadline,
    roles: [{ id: `r-${id}` }],
    project: { title: `Project ${id}`, status, setup_step: 2, organizations: { name: 'Org' } },
  } as unknown as CastingWithProject
}

const candidate = (project: string, status: string, votes: { good?: number; no?: number } = {}) =>
  ({ role_id: `r-${project}`, application_id: `${project}-${status}-${Math.random()}`, name: `Talent ${status}`, status, good_count: votes.good ?? 0, no_count: votes.no ?? 0 }) as unknown as CandidateViewRow

function summary(id: string, statuses: string[], status = 'casting'): ProjectSummary {
  return summarize(casting(id, status), statuses.map((value) => candidate(id, value)))
}

describe('counters (CHG‑4)', () => {
  it('New is New; To review is New + In review; viewed reads as In review', () => {
    const s = summary('a', ['submitted', 'submitted', 'under_review', 'viewed', 'shortlisted', 'callback', 'cast', 'not_selected'])
    expect(s.newCount).toBe(2)
    expect(s.toReview).toBe(4)
    expect(s.shortlisted).toBe(1)
    expect(s.callbacks).toBe(1)
    expect(s.submissions).toBe(8)
  })
})

describe('Review tapes destination (CHG‑1)', () => {
  it('two castings with tapes → My Projects sorted by tapes', () => {
    expect(reviewTapesAction([summary('a', ['submitted']), summary('b', ['under_review'])]).href).toBe('/studio/projects?sort=tapes')
  })
  it('one casting with tapes → its Casting Room', () => {
    expect(reviewTapesAction([summary('a', ['submitted']), summary('b', ['cast'])]).href).toBe('/studio/casting/c-a/review')
  })
  it('none → the first useful action, in order', () => {
    expect(reviewTapesAction([summary('a', ['shortlisted'])]).label).toBe('Make your calls')
    expect(reviewTapesAction([summary('a', [])]).label).toBe('Invite talents')
    expect(reviewTapesAction([summary('a', [], 'draft')]).label).toBe('Publish your project')
    expect(reviewTapesAction([]).label).toBe('New project')
  })
})

describe('Needs your attention', () => {
  it('each line opens the Casting Room filtered on its action', () => {
    const lines = attentionLines([summary('a', ['submitted', 'shortlisted', 'callback'])])
    expect(lines.map((line) => line.href)).toEqual([
      '/studio/casting/c-a/review?status=submitted',
      '/studio/casting/c-a/review?status=shortlisted',
      '/studio/casting/c-a/review?status=callback',
    ])
  })
})

describe('team disagreement', () => {
  it('a Yes and a No on an open audition opens the player on it', () => {
    const s = summarize(casting('a'), [candidate('a', 'under_review', { good: 1, no: 1 }), candidate('a', 'cast', { good: 1, no: 1 })])
    expect(s.disagreements).toHaveLength(1)
    const line = attentionLines([s]).find((item) => item.id.startsWith('split-'))
    expect(line?.href).toMatch(/^\/studio\/casting\/c-a\/review\?watch=/)
  })
})

describe('sort and pins', () => {
  it('pinned projects stay on top, then the chosen order', () => {
    const list = [summary('a', ['submitted']), summary('b', ['submitted', 'submitted', 'submitted'])]
    expect(sortProjects(list, 'tapes', new Set()).map((s) => s.projectId)).toEqual(['b', 'a'])
    expect(sortProjects(list, 'tapes', new Set(['a'])).map((s) => s.projectId)).toEqual(['a', 'b'])
  })
})
