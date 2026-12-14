import { canDecide, decisionOf, type Decision, type ProjectAccess } from '@/lib/access'
import type { ApplicationStatus } from '@/types/database'

/**
 * « Make the call for the team » (Production Spec, S‑15 and Board).
 * New or In review → Shortlist, Pass; Shortlisted → Callback, Pass;
 * Callback → Cast, Pass. Mirrors `application_transitions` (actor `decide`).
 */
export type Call = { status: ApplicationStatus; label: string; decision: Decision }

const SHORTLIST: Call = { status: 'shortlisted', label: 'Shortlist', decision: 'shortlisted' }
const PASS: Call = { status: 'not_selected', label: 'Pass', decision: 'passed' }
const CALLBACK: Call = { status: 'callback', label: 'Callback', decision: 'callback' }
const CAST: Call = { status: 'cast', label: 'Cast', decision: 'cast' }

export const CALLS: Partial<Record<ApplicationStatus, Call[]>> = {
  submitted: [SHORTLIST, PASS],
  under_review: [SHORTLIST, PASS],
  shortlisted: [CALLBACK, PASS],
  callback: [CAST, PASS],
}

/** The calls this person may make from this status (the matrix applied). */
export function callsFor(status: ApplicationStatus, access: ProjectAccess | null | undefined): Call[] {
  return (CALLS[status] ?? []).filter((call) => canDecide(access, call.decision))
}

/** Board drop: may a card in `from` go to `to`? New and In review accept no drop. */
export function canDrop(from: ApplicationStatus, to: ApplicationStatus, access: ProjectAccess | null | undefined): boolean {
  return callsFor(from, access).some((call) => call.status === to)
}

/** Undo a decision (back to In review, never New), for whoever may make that decision. */
export function canRevert(status: ApplicationStatus, access: ProjectAccess | null | undefined): boolean {
  const decision = decisionOf(status)
  return decision ? canDecide(access, decision) : false
}
