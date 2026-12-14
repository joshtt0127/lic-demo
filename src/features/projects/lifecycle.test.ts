import { describe, expect, it } from 'vitest'
import { PROJECT_STATUS_LABEL, roleMissing, setupUrl, VISIBILITY_LABEL } from './lifecycle'

describe('project lifecycle words', () => {
  it('reads the statuses the way the production says them', () => {
    expect(PROJECT_STATUS_LABEL.draft).toBe('Draft')
    expect(PROJECT_STATUS_LABEL.casting).toBe('Live')
    expect(PROJECT_STATUS_LABEL.selection).toBe('Selection')
  })

  it('names the three visibilities', () => {
    expect(VISIBILITY_LABEL).toEqual({ public: 'Open', private_link: 'Unlisted', invite_only: 'Closed' })
  })

  it('reopens setup on the step that was left, and never outside the three steps', () => {
    expect(setupUrl('p1', 2)).toBe('/studio/projects/p1/setup?step=2')
    expect(setupUrl('p1', null)).toBe('/studio/projects/p1/setup?step=1')
    expect(setupUrl('p1', 9)).toBe('/studio/projects/p1/setup?step=1')
  })

  it('lists what a role still needs before it goes live', () => {
    expect(roleMissing({ name: 'Clem', description: ' ', selftape_instructions: null })).toEqual([
      'a description',
      'audition instructions',
    ])
    expect(roleMissing({ name: 'Clem', description: 'Lead', selftape_instructions: 'Scene 3' })).toEqual([])
  })
})
