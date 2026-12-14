import { describe, expect, it } from 'vitest'
import { defaultPermissions, type ProjectAccess } from '@/lib/access'
import { callsFor, canDrop, canRevert } from './decisions'

const access = (over: Partial<ProjectAccess> = {}): ProjectAccess => ({
  role: 'decider',
  isAdmin: false,
  mode: 'team',
  permissions: defaultPermissions('team'),
  ...over,
})

describe('Make the call for the team', () => {
  it('offers the buttons of each status to a Decider', () => {
    expect(callsFor('under_review', access()).map((c) => c.label)).toEqual(['Shortlist', 'Pass'])
    expect(callsFor('shortlisted', access()).map((c) => c.label)).toEqual(['Callback', 'Pass'])
    expect(callsFor('callback', access()).map((c) => c.label)).toEqual(['Cast', 'Pass'])
    expect(callsFor('cast', access())).toEqual([])
  })

  it('offers a Team Reviewer the shortlist only, and a Viewer nothing', () => {
    expect(callsFor('submitted', access({ role: 'reviewer' })).map((c) => c.label)).toEqual(['Shortlist'])
    expect(callsFor('shortlisted', access({ role: 'reviewer' }))).toEqual([])
    expect(callsFor('submitted', access({ role: 'viewer' }))).toEqual([])
  })

  it('refuses any drop into New or In review on the Board', () => {
    expect(canDrop('shortlisted', 'under_review', access())).toBe(false)
    expect(canDrop('shortlisted', 'submitted', access())).toBe(false)
    expect(canDrop('under_review', 'shortlisted', access())).toBe(true)
    expect(canDrop('under_review', 'cast', access())).toBe(false)
  })

  it('lets whoever may make a decision undo it', () => {
    expect(canRevert('not_selected', access())).toBe(true)
    expect(canRevert('not_selected', access({ role: 'reviewer' }))).toBe(false)
    expect(canRevert('not_selected', access({ role: 'reviewer', mode: 'large_team', permissions: defaultPermissions('large_team') }))).toBe(true)
    expect(canRevert('under_review', access())).toBe(false)
  })
})
