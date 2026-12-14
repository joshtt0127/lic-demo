import { describe, expect, it } from 'vitest'
import {
  deadlineLabel,
  isClosingSoon,
  relativeTime,
  statusStepIndex,
  talentFacingStatus,
} from './format'

/** Small but user-visible: these strings are read on every casting card. */

describe('deadlineLabel', () => {
  it('says "day" for one day and "days" beyond', () => {
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
    expect(deadlineLabel(inDays(1))).toBe('Closes in 1 day')
    expect(deadlineLabel(inDays(3))).toBe('Closes in 3 days')
  })

  it('counts in hours on the last day', () => {
    const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
    expect(deadlineLabel(inHours(5))).toBe('Closes in 5h')
  })

  it('reports a past deadline as closed, and no deadline as such', () => {
    expect(deadlineLabel(new Date(Date.now() - 86_400_000).toISOString())).toBe('Closed')
    expect(deadlineLabel(null)).toBe('No deadline')
  })

  it('flags a deadline within three days as closing soon', () => {
    expect(isClosingSoon(new Date(Date.now() + 2 * 86_400_000).toISOString())).toBe(true)
    expect(isClosingSoon(new Date(Date.now() + 9 * 86_400_000).toISOString())).toBe(false)
    expect(isClosingSoon(null)).toBe(false)
  })
})

describe('relativeTime', () => {
  it('reads in minutes, hours then days', () => {
    expect(relativeTime(new Date(Date.now() - 30_000).toISOString())).toBe('just now')
    expect(relativeTime(new Date(Date.now() - 20 * 60_000).toISOString())).toBe('20m ago')
    expect(relativeTime(new Date(Date.now() - 5 * 3_600_000).toISOString())).toBe('5h ago')
    expect(relativeTime(new Date(Date.now() - 3 * 86_400_000).toISOString())).toBe('3d ago')
  })
})

describe('statusStepIndex', () => {
  it('places each status on the talent-facing ladder', () => {
    expect(statusStepIndex('submitted')).toBe(0)
    expect(statusStepIndex('under_review')).toBe(1)
    expect(statusStepIndex('shortlisted')).toBe(2)
    expect(statusStepIndex('cast')).toBe(4)
  })

  it('puts terminal states outside the ladder', () => {
    expect(statusStepIndex('not_selected')).toBe(5)
    expect(statusStepIndex('withdrawn')).toBe(5)
  })
})

describe('what a talent reads of their application', () => {
  it('never says "seen" — it says the work is in progress', () => {
    expect(talentFacingStatus('viewed')).toBe('inProgress')
    expect(talentFacingStatus('under_review')).toBe('inProgress')
  })

  it('keeps the good news intact', () => {
    expect(talentFacingStatus('shortlisted')).toBe('shortlisted')
    expect(talentFacingStatus('callback')).toBe('callback')
    expect(talentFacingStatus('cast')).toBe('cast')
  })

  it('tells someone the casting ended instead of leaving them mid-ladder', () => {
    expect(talentFacingStatus('submitted', 'archived')).toBe('castingCancelled')
    expect(talentFacingStatus('under_review', 'closed', 'archived')).toBe('castingCancelled')
  })

  it('keeps Selection quiet: submissions closed, the team still decides', () => {
    expect(talentFacingStatus('under_review', 'closed', 'selection')).toBe('inProgress')
    expect(talentFacingStatus('not_selected', 'closed', 'selection')).toBe('inProgress')
  })

  it('does not tell a pass while the casting is still open', () => {
    expect(talentFacingStatus('not_selected')).toBe('inProgress')
    expect(talentFacingStatus('not_selected', 'published')).toBe('inProgress')
  })

  it('leaves a settled application alone, whatever the casting did', () => {
    expect(talentFacingStatus('cast', 'closed')).toBe('cast')
    expect(talentFacingStatus('not_selected', 'closed', 'cast')).toBe('notSelected')
    expect(talentFacingStatus('withdrawn', 'archived')).toBe('withdrawn')
  })
})
