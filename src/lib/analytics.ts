import { supabase, isSupabaseConfigured } from '@/lib/supabase'

/**
 * Product analytics — a thin abstraction, deliberately not a vendor SDK.
 *
 * Events are appended to `public.analytics_events` (RLS: you may only write your
 * own rows) and mirrored to the console in dev. Swapping in PostHog/Amplitude
 * later means changing `sinks`, nothing else.
 *
 * `track()` never throws and never blocks the UI: analytics must not be able to
 * break a user action.
 */

export type AnalyticsEvent =
  | 'account_created'
  | 'audition_invite_sent'
  | 'command_center_item_opened'
  | 'signed_in'
  | 'account_type_selected'
  | 'onboarding_step_completed'
  | 'onboarding_completed'
  | 'profile_updated'
  | 'profile_completed'
  | 'media_uploaded'
  | 'profile_photo_set'
  | 'added_to_playlist'
  | 'organization_created'
  | 'project_created'
  | 'project_duplicated'
  | 'role_created'
  | 'casting_created'
  | 'casting_published'
  | 'casting_viewed'
  | 'casting_saved'
  | 'application_started'
  | 'application_submitted'
  | 'self_tape_uploaded'
  | 'candidate_reviewed'
  | 'candidate_shortlisted'
  | 'candidate_status_changed'
  | 'message_sent'
  | 'search_saved'
  | 'brief_recorded'

type Props = Record<string, string | number | boolean | null | undefined>

const isDev = import.meta.env.DEV

async function persist(name: AnalyticsEvent, props: Props) {
  if (!isSupabaseConfigured) return
  const { data } = await supabase.auth.getSession()
  const profileId = data.session?.user.id
  if (!profileId) return

  const { error } = await supabase
    .from('analytics_events')
    .insert({ profile_id: profileId, name, props })
  if (!error) return

  /**
   * Une seule reprise, et uniquement pour la course qu'on a observée.
   *
   * `signed_in` part à l'instant précis où la session vient d'être établie, et
   * un balayage de la production l'a vu partir avec un jeton que le serveur a
   * refusé — une fois sur trois exécutions. L'événement était perdu et la
   * console affichait un 401 rouge sur une application qui marchait.
   *
   * On relit donc la session : si elle a changé entre-temps, c'est exactement
   * cette course, et le second essai passe. Si elle est identique, le refus
   * vient d'ailleurs et insister ne ferait qu'un deuxième 401 — on s'arrête.
   * L'analytique reste au mieux-effort : elle ne doit jamais coûter plus que
   * ce qu'elle rapporte.
   */
  // Le jeton n'est pas toujours appliqué aux requêtes au moment exact de la
  // connexion (le smoke de production le voyait encore) : une pause courte, une
  // seule reprise, et seulement si la même personne est toujours connectée.
  await new Promise((resolve) => setTimeout(resolve, 1500))
  const { data: after } = await supabase.auth.getSession()
  if (after.session?.user.id !== profileId) return
  await supabase.from('analytics_events').insert({ profile_id: profileId, name, props })
}

export function track(name: AnalyticsEvent, props: Props = {}): void {
  if (isDev) console.debug('[analytics]', name, props)
  // « signed_in » part à l'instant où la session naît, avant que le client ne
  // l'applique aux requêtes : on le laisse s'installer plutôt que d'essuyer un 401.
  const delay = name === 'signed_in' || name === 'account_created' ? 1500 : 0
  setTimeout(() => {
    void persist(name, props).catch(() => {
      // Analytics is best-effort by design.
    })
  }, delay)
}
