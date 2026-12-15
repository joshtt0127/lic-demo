import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, Users } from 'lucide-react'
import { Button, Card, FormError, FullPageLoader, Logo, Spinner, TextField } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthProvider'
import { useOrganizationMutations } from '@/features/organizations/queries'
import { errorMessage } from '@/lib/supabase'
import { castingOfProject, describeInvite, requestNewInvite } from '@/data/repositories/teamAccess'
import { useT } from '@/lib/i18n'

/**
 * Le lien d'invitation reçu par e-mail.
 *
 * Il n'y a rien à saisir : le jeton est dans l'URL, la base vérifie qu'il est
 * valide, non expiré, non utilisé, et adressé à l'adresse du compte connecté.
 * Si la personne n'est pas connectée, `RequireAuth` l'envoie se connecter et la
 * ramène ici — le lien survit au détour par l'inscription.
 *
 * Les erreurs sont dites telles quelles (« envoyée à une autre adresse »,
 * « déjà utilisée », « expirée ») : deviner pourquoi un lien ne marche pas est
 * la pire expérience qu'on puisse offrir à quelqu'un qu'on vient d'inviter.
 */
export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const t = useT()
  const { joinByToken } = useOrganizationMutations(profile?.id)

  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [next, setNext] = useState('/studio')
  // Deux montages en StrictMode ne doivent pas consommer le jeton deux fois.
  const attempted = useRef(false)

  useEffect(() => {
    if (!token || attempted.current) return
    attempted.current = true
    joinByToken
      .mutateAsync(token)
      .then(async (joined) => {
        // Un Guest arrive sur son projet ; un Member sur le premier projet partagé, sinon l'accueil.
        const castingId = joined.project_id ? await castingOfProject(joined.project_id) : null
        if (castingId) setNext(`/studio/casting/${castingId}/review`)
        setDone(true)
      })
      .catch((joinError) => setError(errorMessage(joinError, t('invite.failed'))))
  }, [token, joinByToken, t])

  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => navigate(next, { replace: true }), 1200)
    return () => clearTimeout(timer)
  }, [done, navigate, next])

  if (!token) return <Navigate to="/" replace />

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-paper px-6 py-16">
      <Card className="w-full max-w-md text-center">
        <div className="flex justify-center">
          <Logo size={26} />
        </div>

        {done ? (
          <>
            <span className="mx-auto mt-6 flex h-11 w-11 items-center justify-center rounded-full bg-signal-good-bg text-signal-good">
              <Check className="h-5 w-5" />
            </span>
            <h1 className="mt-4 text-lg font-bold tracking-tight text-ink">
              {t('invite.joined')}
            </h1>
            <p className="mt-2 text-sm text-muted">{t('invite.joinedHint')}</p>
          </>
        ) : error ? (
          <>
            <h1 className="mt-6 text-lg font-bold tracking-tight text-ink">
              {t('invite.cannotJoin')}
            </h1>
            <div className="mt-3"><FormError>{error}</FormError></div>
            {/expired/i.test(error) && (
              <p className="mt-3 text-sm text-muted">
                Request a new invitation: ask the person who invited you to press « Resend ».
              </p>
            )}
            <Button className="mt-5" variant="ghost" onClick={() => navigate('/continue')}>
              {t('invite.continue')}
            </Button>
          </>
        ) : (
          <>
            <span className="mx-auto mt-6 flex h-11 w-11 items-center justify-center rounded-full bg-paper text-ink">
              <Users className="h-5 w-5" />
            </span>
            <h1 className="mt-4 flex items-center justify-center gap-2 text-lg font-bold tracking-tight text-ink">
              <Spinner className="h-4 w-4" />
              {t('invite.joining')}
            </h1>
          </>
        )}
      </Card>
    </div>
  )
}

/**
 * S‑07 : le lien d'invitation, ouvert sans être connecté. On voit à quoi l'on
 * est invité, l'adresse est déjà remplie (elle vient de l'invitation, donc elle
 * est vérifiée), on choisit un mot de passe, puis le profil (S‑05) ; jamais le
 * choix du compte ni l'étape organisation. Un lien expiré le dit et permet de
 * demander un nouveau lien à la personne qui a invité.
 */
export function InviteRoute() {
  const { ready, session } = useAuth()
  if (!ready) return <FullPageLoader />
  return session ? <InviteAcceptPage /> : <InviteLanding />
}

function InviteLanding() {
  const { token } = useParams<{ token: string }>()
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const invite = useQuery({
    queryKey: ['invite-landing', token],
    queryFn: () => describeInvite(token as string),
    enabled: Boolean(token),
    retry: false,
  })
  const [form, setForm] = useState({ firstName: '', lastName: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [requested, setRequested] = useState<'idle' | 'sending' | 'sent'>('idle')
  const signInHref = `/auth/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`

  if (!token) return <Navigate to="/" replace />

  async function createAccount(event: React.FormEvent) {
    event.preventDefault()
    if (!invite.data) return
    const next: Record<string, string> = {}
    if (!form.firstName.trim()) next.firstName = 'First name is required'
    if (!form.lastName.trim()) next.lastName = 'Last name is required'
    if (form.password.length < 8) next.password = 'At least 8 characters'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setPending(true)
    setFormError(null)
    const result = await signUp({
      email: invite.data.email,
      password: form.password,
      firstName: form.firstName,
      lastName: form.lastName,
      accountType: 'production',
    })
    setPending(false)
    if (result.error) {
      // Un compte existe déjà pour cette adresse : on se connecte, puis le lien reprend.
      if (/already|registered|exists/i.test(result.error)) return navigate(signInHref)
      return setFormError(result.error)
    }
    if (result.needsConfirmation) return setFormError('Check your inbox to confirm your address, then open this link again.')
    // Connecté : la même adresse affiche l'acceptation, puis le profil (S‑05).
    navigate(`/invite/${token}`, { replace: true })
  }

  async function askAgain() {
    setRequested('sending')
    try {
      await requestNewInvite(token as string)
      setRequested('sent')
    } catch {
      setRequested('idle')
      setFormError('The request could not be sent. Ask the person who invited you to press « Resend ».')
    }
  }

  const data = invite.data
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-paper px-6 py-16">
      <Card className="w-full max-w-md">
        <div className="flex justify-center">
          <Logo size={26} />
        </div>
        {invite.isPending ? (
          <div className="mt-8 flex justify-center">
            <Spinner />
          </div>
        ) : !data || data.used ? (
          <div className="text-center">
            <h1 className="mt-6 text-lg font-bold tracking-tight text-ink">This invitation cannot be used</h1>
            <p className="mt-2 text-sm text-muted">
              {data?.used ? 'It has already been accepted.' : 'The link is incomplete or was withdrawn.'} Already have an account?
            </p>
            <Link to={signInHref} className="mt-5 inline-flex text-sm font-semibold text-link hover:underline">
              Sign in
            </Link>
          </div>
        ) : data.expired ? (
          <div className="text-center">
            <h1 className="mt-6 text-lg font-bold tracking-tight text-ink">This invitation has expired</h1>
            <p className="mt-2 text-sm text-muted">
              Your invitation to {data.what} is no longer valid. The person who invited you can send a new link.
            </p>
            {formError && (
              <div className="mt-3">
                <FormError>{formError}</FormError>
              </div>
            )}
            {requested === 'sent' ? (
              <p className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-signal-good">
                <Check className="h-4 w-4" /> Request sent. You will receive a new email.
              </p>
            ) : (
              <Button className="mt-5" onClick={askAgain} disabled={requested === 'sending'} icon={requested === 'sending' ? <Spinner /> : undefined}>
                Request a new invitation
              </Button>
            )}
          </div>
        ) : (
          <form onSubmit={createAccount} noValidate>
            <div className="mt-6 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-paper text-ink">
                <Users className="h-5 w-5" />
              </span>
              <h1 className="mt-4 text-lg font-bold tracking-tight text-ink">Join {data.what}</h1>
              <p className="mt-1 text-sm text-muted">Choose a password, then tell the team who you are.</p>
            </div>
            <div className="mt-6 flex flex-col gap-4">
              <TextField label="Email" value={data.email} readOnly hint="From your invitation" />
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="First name"
                  value={form.firstName}
                  onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))}
                  error={errors.firstName}
                  autoComplete="given-name"
                />
                <TextField
                  label="Last name"
                  value={form.lastName}
                  onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))}
                  error={errors.lastName}
                  autoComplete="family-name"
                />
              </div>
              <TextField
                label="Password"
                type="password"
                value={form.password}
                onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                error={errors.password}
                autoComplete="new-password"
                placeholder="At least 8 characters"
              />
              {formError && <FormError>{formError}</FormError>}
              <Button type="submit" disabled={pending} icon={pending ? <Spinner /> : undefined}>
                Create account and join
              </Button>
              <p className="text-center text-sm text-muted">
                Already have an account?{' '}
                <Link to={signInHref} className="font-semibold text-link hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
          </form>
        )}
      </Card>
    </div>
  )
}
