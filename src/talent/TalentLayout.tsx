import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { ArrowLeft, Bell, Clapperboard, Film, Home, MessageCircle, Search, User } from 'lucide-react'
import { Logo } from '@/components/ui'
import { FrozenOutlet, PageTransition } from '@/components/PageTransition'
import { OfflineBar } from '@/components/OfflineBar'
import { ScrollMemory } from '@/components/ScrollMemory'
import { UserMenu } from '@/components/UserMenu'
import { useAuth } from '@/features/auth/AuthProvider'
import { useUnreadCounts } from '@/features/notifications/queries'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { useT, type Translate } from '@/lib/i18n'
import { useLiveMessaging } from '@/features/messaging/useLiveMessaging'
import { cn } from '@/lib/cn'

/** Badge counts come from the database (see `useUnreadCounts`). */
function navItems(unread: { messages: number; notifications: number }, t: Translate) {
  return [
    { to: '/talent', label: t('nav.home'), short: t('nav.home.short'), icon: Home, end: true, badge: 0 },
    {
      to: '/talent/casting-calls',
      label: t('nav.castings'),
      short: t('nav.castings.short'),
      icon: Clapperboard,
      badge: 0,
    },
    { to: '/talent/auditions', label: t('nav.auditions'), short: t('nav.auditions.short'), icon: Film, badge: 0 },
    {
      to: '/talent/messages',
      label: t('nav.messages'),
      short: t('nav.messages.short'),
      icon: MessageCircle,
      badge: unread.messages,
    },
    {
      to: '/talent/notifications',
      label: t('nav.notifications'),
      short: t('nav.notifications.short'),
      icon: Bell,
      badge: unread.notifications,
    },
    { to: '/talent/profile', label: t('nav.profile'), short: t('nav.profile.short'), icon: User, badge: 0 },
  ]
}

/**
 * Talent app shell.
 *
 * Desktop: LinkedIn-style top nav. Phone: the nav moves to a bottom tab bar,
 * where a thumb can reach it — the same routes and the same badges, not a
 * second app.
 *
 * Trois détails qui font la différence entre un site et une application, et qui
 * se voient surtout sur un téléphone :
 *   · `100dvh` et non `100vh` : la barre d'URL de Safari se rétracte au scroll,
 *     et `100vh` laisserait la barre d'onglets sous le pouce mais hors écran ;
 *   · `ScrollRestoration` : revenir d'une annonce rend le feed **à l'endroit
 *     où on l'avait laissé**, ce qu'aucun comédien ne pardonne autrement ;
 *   · les encoches : `env(safe-area-inset-*)` en haut comme en bas, une fois
 *     l'app posée sur l'écran d'accueil (voir `viewport-fit=cover`).
 */
export function TalentLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const [search, setSearch] = useState('')
  const t = useT()
  const unread = useUnreadCounts(profile?.id)
  useLiveMessaging(profile?.id)
  const nav = navItems(
    {
      messages: unread.data?.messages ?? 0,
      notifications: unread.data?.notifications ?? 0,
    },
    t,
  )

  return (
    <div className="flex min-h-[100dvh] flex-col bg-paper">
      {/* Rend le feed là où on l'a laissé quand on revient d'une annonce. */}
      <ScrollMemory />

      <header className="sticky top-0 z-30 border-b border-line bg-card pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center gap-2 px-4 sm:gap-3 sm:px-6">
          {/* Une flèche seule n'a pas de nom : un lecteur d'écran annonce
              « lien », et rien d'autre. */}
          <Link
            to="/"
            aria-label={t('nav.backHome')}
            className="inline-flex items-center text-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <Link to="/talent" className="-my-1.5 flex shrink-0 items-center py-1.5">
            <Logo size={22} />
          </Link>

          {/* Real search: it queries the published casting calls. */}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              const query = search.trim()
              navigate(query ? `/talent/casting-calls?q=${encodeURIComponent(query)}` : '/talent/casting-calls')
            }}
            className="relative ml-2 hidden h-10 max-w-[220px] flex-1 items-center md:flex"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('nav.searchCastings')}
              aria-label={t('nav.searchCastingsAria')}
              className="h-10 w-full rounded-btn border border-line bg-paper pl-9 pr-3 text-sm text-ink outline-none transition-colors placeholder:text-muted hover:border-ink/20 focus:border-ink/30 focus:bg-card"
            />
          </form>

          {/* On a phone this nav lives at the bottom of the screen instead. */}
          <nav className="no-scrollbar ml-1 hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto sm:ml-2 sm:flex sm:gap-1 lg:justify-center">
            {nav.map(({ to, label, icon: Icon, end, badge }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'relative flex min-h-[44px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-btn px-2 py-2 text-[11px] font-medium transition-colors sm:px-3',
                    isActive ? 'text-ink' : 'text-muted hover:text-ink',
                  )
                }
              >
                {({ isActive }: { isActive: boolean }) => (
                  <>
                    <span className="relative">
                      <Icon className="h-[19px] w-[19px]" />
                      {!!badge && (
                        <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-signal-no px-1 font-mono text-[9px] font-bold text-white">
                          {badge}
                        </span>
                      )}
                    </span>
                    <span className="hidden sm:block">{label}</span>
                    {isActive && <span className="absolute -bottom-[15px] h-[2px] w-full bg-ink" />}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <Link
            to="/talent/casting-calls"
            aria-label={t('nav.searchCastingsAria')}
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink sm:hidden"
          >
            <Search className="h-[19px] w-[19px]" />
          </Link>

          <LanguageSwitcher compact className="hidden shrink-0 sm:inline-flex" />

          <div className="shrink-0 border-l border-line pl-2 sm:pl-3">
            <UserMenu compact profileHref="/talent/profile" />
          </div>
        </div>
      </header>

      {/* La marge basse dégage la barre d'onglets **et** la barre d'accueil. */}
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-[calc(env(safe-area-inset-bottom)+84px)] pt-5 sm:px-6 sm:py-6 sm:pb-6">
        <AnimatePresence mode="wait">
          <PageTransition key={location.pathname}>
            <FrozenOutlet />
          </PageTransition>
        </AnimatePresence>
      </main>

      <OfflineBar />

      {/* ── Phone tab bar ── */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 backdrop-blur sm:hidden">
        <ul className="mx-auto flex max-w-[520px] items-stretch justify-between px-2 pb-[env(safe-area-inset-bottom)]">
          {nav
            .filter((item) => item.to !== '/talent/profile')
            .map(({ to, short, icon: Icon, end, badge }) => (
              <li key={to} className="flex-1">
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-btn text-[10px] font-semibold transition-colors',
                      isActive ? 'text-ink' : 'text-muted',
                    )
                  }
                >
                  <span className="relative">
                    <Icon className="h-[21px] w-[21px]" />
                    {!!badge && (
                      <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-signal-no px-1 font-mono text-[9px] font-bold text-white">
                        {badge}
                      </span>
                    )}
                  </span>
                  {short}
                </NavLink>
              </li>
            ))}
        </ul>
      </nav>
    </div>
  )
}
