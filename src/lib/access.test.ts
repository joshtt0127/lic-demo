import { describe, expect, it } from 'vitest'
import {
  canSimulate,
  ASSIGNABLE_ORG_ROLES,
  can,
  canAccessSurface,
  canDecide,
  canDecideAny,
  canEditProject,
  canRate,
  canSeeProject,
  decisionOf,
  defaultPermissions,
  displayName,
  effectivePermissions,
  homeRouteFor,
  isOnboarded,
  type ProjectAccess,
} from './access'
import type { ProfileRow } from '@/types/database'

const base: ProfileRow = {
  id: 'p1',
  account_type: 'talent',
  first_name: 'Maya',
  last_name: 'Reyes',
  avatar_url: null,
  locale: 'en',
  email_notifications: true,
  city: 'Los Angeles',
  country: 'US',
  onboarding_step: null,
  adult_confirmed_at: null,
  platform_role: 'none' as const,
  suspended_at: null,
  suspended_reason: null,
  onboarding_completed_at: '2026-09-01T10:00:00Z',
  created_at: '2026-09-01T10:00:00Z',
  updated_at: '2026-09-01T10:00:00Z',
}

describe('routing by account type', () => {
  it('sends a fresh account to the onboarding', () => {
    expect(homeRouteFor({ ...base, account_type: null })).toBe('/onboarding')
  })

  it('keeps an unfinished onboarding in the wizard', () => {
    expect(homeRouteFor({ ...base, onboarding_completed_at: null })).toBe('/onboarding')
  })

  it('sends each account type to its own surface', () => {
    expect(homeRouteFor(base)).toBe('/talent')
    expect(homeRouteFor({ ...base, account_type: 'production' })).toBe('/studio')
  })

  it('treats a missing profile as not onboarded', () => {
    expect(isOnboarded(null)).toBe(false)
    expect(homeRouteFor(null)).toBe('/onboarding')
  })
})

describe('surface access', () => {
  it('lets a talent into the talent space only', () => {
    expect(canAccessSurface(base, 'talent')).toBe(true)
    expect(canAccessSurface(base, 'studio')).toBe(false)
  })

  it('lets production into the studio only', () => {
    const production = { ...base, account_type: 'production' as const }
    expect(canAccessSurface(production, 'studio')).toBe(true)
    expect(canAccessSurface(production, 'talent')).toBe(false)
  })

  it('refuses everything without an account type', () => {
    expect(canAccessSurface({ ...base, account_type: null }, 'talent')).toBe(false)
  })
})

describe('organization capabilities', () => {
  it('lets owners and casting directors publish a casting', () => {
    expect(can('owner', 'casting:publish')).toBe(true)
    expect(can('casting_director', 'casting:publish')).toBe(true)
  })

  it('separates administering the organization from owning it', () => {
    // Un admin gère l'équipe au quotidien…
    expect(can('admin', 'org:manage')).toBe(true)
    expect(can('admin', 'org:invite')).toBe(true)
    // …mais il ne décide pas de qui possède l'organisation.
    expect(can('admin', 'org:transfer')).toBe(false)
    expect(can('owner', 'org:transfer')).toBe(true)
  })

  it('no longer offers casting director when assigning a role', () => {
    expect(ASSIGNABLE_ORG_ROLES).toEqual(['admin', 'member'])
  })

  it('lets a member create projects, but decide only through a project role', () => {
    expect(can('member', 'project:create')).toBe(true)
    expect(can('member', 'casting:publish')).toBe(false)
    expect(can('member', 'candidate:decide')).toBe(false)
  })

  it('refuses a non-member', () => {
    expect(can(null, 'candidate:review')).toBe(false)
  })
})

describe('displayName', () => {
  it('joins the names and falls back when empty', () => {
    expect(displayName(base)).toBe('Maya Reyes')
    expect(displayName({ ...base, first_name: null, last_name: null })).toBe('Your profile')
  })
})

const access = (over: Partial<ProjectAccess> = {}): ProjectAccess => ({
  role: 'reviewer',
  isAdmin: false,
  mode: 'team',
  permissions: defaultPermissions('team'),
  ...over,
})

describe('project access (Production Spec, « Team castings »)', () => {
  it('lets a Decider make every decision by default', () => {
    const decider = access({ role: 'decider' })
    expect(['shortlisted', 'passed', 'callback', 'cast'].every((d) => canDecide(decider, d as never))).toBe(true)
  })

  it('lets a Team Reviewer shortlist only', () => {
    const reviewer = access()
    expect(canDecide(reviewer, 'shortlisted')).toBe(true)
    expect(canDecide(reviewer, 'passed')).toBe(false)
    expect(canDecide(reviewer, 'callback')).toBe(false)
    expect(canDecide(reviewer, 'cast')).toBe(false)
  })

  it('lets a Large team Reviewer pass at first screening', () => {
    const reviewer = access({ mode: 'large_team', permissions: defaultPermissions('large_team') })
    expect(canDecide(reviewer, 'passed')).toBe(true)
    expect(canDecide(reviewer, 'cast')).toBe(false)
  })

  it('never lets a Viewer rate or decide, but lets them watch', () => {
    const viewer = access({ role: 'viewer' })
    expect(canSeeProject(viewer)).toBe(true)
    expect(canRate(viewer)).toBe(false)
    expect(canDecideAny(viewer)).toBe(false)
  })

  it('keeps managing the team apart from deciding', () => {
    const producer = access({ role: null, isAdmin: true })
    expect(canEditProject(producer)).toBe(true)
    expect(canDecideAny(producer)).toBe(false)
  })

  it('applies a cell changed by a Decider over the default', () => {
    const matrix = effectivePermissions('team', { reviewer: { callback: true } })
    expect(matrix.reviewer.callback).toBe(true)
    expect(matrix.reviewer.shortlisted).toBe(true)
    expect(matrix.decider.cast).toBe(true)
  })

  it('reads a status as the decision it stands for', () => {
    expect(decisionOf('not_selected')).toBe('passed')
    expect(decisionOf('under_review')).toBeNull()
  })
})

describe('canSimulate (The Wall)', () => {
  const base = { mode: 'team' as const, permissions: defaultPermissions('team') }
  it('lets Deciders, Reviewers and Project Admins simulate, never Viewers', () => {
    expect(canSimulate({ ...base, role: 'decider', isAdmin: false })).toBe(true)
    expect(canSimulate({ ...base, role: 'reviewer', isAdmin: false })).toBe(true)
    expect(canSimulate({ ...base, role: null, isAdmin: true })).toBe(true)
    expect(canSimulate({ ...base, role: 'viewer', isAdmin: false })).toBe(false)
    expect(canSimulate(null)).toBe(false)
  })
})
