# Let It Cast — démo investisseur

Webapp de casting (type « LinkedIn + Cast It Talent + TikTok pour acteurs »).
**En migration vers un POC full-stack** : Supabase (Postgres + Auth + Storage + RLS)
remplace progressivement les fixtures. Voir `docs/FULLSTACK_MIGRATION_PLAN.md` pour
l'ordre des slices et `docs/DATABASE.md` pour le modèle de données.
Règle absolue : pas de faux bouton — ce qui est visible doit fonctionner réellement
et survivre à un refresh / une reconnexion.

## Stack

- **Vite + React 18 + TypeScript**
- **Tailwind CSS** (v3, `tailwind.config.js` + tokens dans `src/styles/tokens.ts`)
- **React Router v6** (`createBrowserRouter`, voir `src/router.tsx`) — navigation réelle
- **framer-motion** (transitions / micro-animations)
- **lucide-react** (icônes)
- **recharts** (graphiques — utiliser les couleurs de `src/styles/tokens.ts`)
- Polices : **Inter** (variable) + **IBM Plex Mono** via `@fontsource` (importées dans `src/index.css`)
- **Supabase** (`@supabase/supabase-js`) — client unique dans `src/lib/supabase.ts`
- **@tanstack/react-query** — cache / loading / erreurs des données serveur
- **zod** — validation des formulaires (`src/features/auth/validation.ts`)
- **vitest** + @testing-library/react — tests unitaires et de rendu

Commandes : `npm run dev` · `npm run build` · `npm run typecheck` · `npm test` ·
`npm run db:push` (migrations) · `npm run db:types` · `npm run smoke` (26 écrans
de la production, erreurs réelles).
`npm run db:seed:review` remet à zéro la démo de l'Audition Review Queue™ :
MasterChef Australia, saison 17 (28 vraies self-tapes, quatre producteurs) et
Big Brother Australia, saison 16 (la mémoire des pass).

⚠️ **Une seule base pour le dev et la prod** — décision assumée, pas d'oubli.
D'où une règle de travail : **`node scripts/db.mjs check` avant `db:push`**. La
répétition joue les migrations en attente dans une transaction annulée, donc
sur le vrai schéma et sans rien garder. `node scripts/db.mjs residue` dit ce que
les tests et les démos ont laissé. Le filet de dernier recours est la sauvegarde
quotidienne Supabase (plan Pro, 7 jours).

## Auth & access control

- `src/features/auth/AuthProvider.tsx` — session Supabase persistée + profil (`profiles`),
  `signUp` / `signIn` / `signOut` / reset de mot de passe / `setAccountType`.
- `src/features/auth/guards.tsx` — `RequireAuth`, `RequireSurface` (talent vs studio),
  `RedirectIfSignedIn`. Les guards attendent la restauration de session (`ready`) :
  un refresh sur une page protégée ne doit jamais flasher l'écran de connexion.
- `src/lib/access.ts` — **source unique** des règles d'accès : `homeRouteFor`,
  `canAccessSurface`, capacités par rôle d'organisation (`can(role, capability)`).
  Ne jamais écrire de `if (user.type === …)` dans un composant.
- Onboarding commun : `/onboarding` (choix talent/production puis identité), reprise
  automatique à l'étape en cours depuis l'état du profil.
- `src/data/repositories/*` — accès aux tables. Les composants passent par un
  repository ou un hook, jamais par `supabase` directement.

## Architecture / routing

Trois surfaces dans une seule app (+ `/auth/*` et `/onboarding`) :

| Route            | Surface                              | Layout |
| ---------------- | ------------------------------------ | ------ |
| `/`              | Launcher de la démo                  | `pages/Launcher.tsx` |
| `/pitch`         | Pitch (placeholder)                  | `pages/Pitch.tsx` |
| `/studio/*`      | **Production** (desktop, pleine largeur) | `studio/StudioLayout.tsx` |
| `/app`           | **Aperçu téléphone** : l'app talent réelle dans un cadre iPhone (iframe) | `pages/PhonePreview.tsx` |
| `/talent/*`      | **Talent** (desktop pleine largeur, tab bar en bas sur téléphone) | `talent/TalentLayout.tsx` |

- **Studio** sous-routes : `/studio` (home), `/studio/casting-calls`, `/studio/casting/:id`
  (dashboard) et `/studio/casting/:id/review` (**The Casting Room** : List, Grid et Board ;
  `/console` y redirige), `/studio/projects`, `/studio/talent`, `/studio/calendar`,
  `/studio/reports` (**analytics** : entonnoir, volume hebdo, délais médians, tableau par
  casting, activité d'équipe, export CSV), `/studio/team`, `/studio/settings`,
  `/studio/messages`, `/studio/notifications`.
- **Messagerie production → talent** : `features/messaging/startConversation()` ouvre (ou réutilise,
  par contexte `application`/`role`/`direct`) un fil et envoie le premier message ;
  `features/messaging/MessageTalentModal.tsx` est le point d'entrée, câblé sur la fiche talent
  (`StudioTalentProfilePage`), chaque ligne du Talent Recruiter et la review d'un candidat
  (`CandidateReviewModal` → `CastingDashboardPage`). Le talent reçoit le message dans son inbox et
  la notification est écrite par le trigger `notify_new_message`. `/studio/messages?conversation=<id>`
  ouvre directement le fil.
- **`/studio/calendar`** : vraie vue mois (grille lundi→dimanche, Today/mois précédent/suivant),
  KPI du mois, panneau du jour sélectionné et « Next up », + bascule **Agenda** groupée par mois.
  Les entrées sont les colonnes existantes (`casting_calls.deadline_at`, `projects.shooting_start`
  /`shooting_end`, les jours entre les deux = fenêtre de tournage) — et le calendrier **écrit** :
  choisir un casting sans deadline pose `deadline_at` sur le jour sélectionné.
- **App** sous-routes : `/app` (découverte), `/app/profile`, `/app/casting/:id`, `/app/selftape/:id`, `/app/auditions`.
- L'app talent mobile s'affiche **à l'intérieur d'un cadre de téléphone** (`components/PhoneFrame.tsx`),
  centré sur fond neutre, avec une zone scrollable interne et une **tab bar en bas dans le cadre** :
  Casting calls · Snap apply · Auditions · Profile.
- **Talent desktop** (`/talent`) : espace complet avec nav du haut façon LinkedIn (Home · Casting calls ·
  Auditions · Messages · Notifications · My profile), badges non-lus sur Messages/Notifications.
  - `/talent` (Home) : **feed façon LinkedIn** (`talent/TalentHome.tsx`) — colonne de gauche
    (identité + complétion + « Your numbers »), colonne centrale = le feed, colonne de droite
    (auditions / notifications / messages) à partir de `xl`. Chaque casting publié est un **post**
    (`talent/feed/CastingPost.tsx`) : l'organisation de production est l'auteur (embed
    `projects → organizations`), le corps porte titre + description + chips (lieu, rôles, cachet,
    deadline), l'affiche est recadrée à hauteur fixe, puis **un rôle = une ligne actionnable**
    (statut réel si déjà postulé, sinon `Apply` qui ouvre `features/applications/ApplyModal.tsx`
    sans quitter le feed) et une barre d'actions View roles / Save (`saved_castings`) / Share
    (copie du lien public `/casting/:id`). Les propres candidatures du compte s'intercalent comme
    posts d'activité (`talent/feed/ActivityPost.tsx`) triés par date. Filtres réels :
    Recent / Closing / Saved / Applied.
  - `/talent/casting-calls` : castings qui matchent Maya, CTA direct vers le self-tape (`/app/selftape/:id`).
  - `/talent/auditions` : avancement de chaque audition (stepper Self-tape → Submitted → Under review → Shortlisted).
  - `/talent/messages` : messagerie interne (liste de conversations + thread), état React local.
  - `/talent/notifications` : flux d'alertes (nouveau casting, statut d'audition, message) avec lu/non-lu.
  - `/talent/profile` : fiche talent type LinkedIn (`talent/TalentProfilePage.tsx`), entièrement éditable en
    local (cover/avatar, headline, bio, skills + niveau de maîtrise, appearance — genre/ethnicités/playing age,
    expériences/credits avec lieu + site web, photos & book / self-tapes séparés, training, posts) via
    `components/EditModal.tsx` — état React local initialisé depuis `mayaProfile`, pas de persistance.

## Données (fixtures)

Tout vit dans **`src/data/`**, typé dans `src/data/types.ts`, ré-exporté par `src/data/index.ts`.
**L'app lit toujours depuis ces fixtures — ne jamais coder de données métier dans l'UI.**

- `talents.ts`, `users.ts` (production + équipe), `projects.ts` (projets **et** rôles),
  `auditions.ts`, `feed.ts`, `sides.ts`, `sceneAnalysis.ts`.
- ⚠️ Contenu actuel = **placeholder** : sera remplacé par les données de l'annexe.
  Chaque fichier expose un tableau + un index `…ById`.

## Design system

Tokens : Tailwind (`tailwind.config.js`) + miroir JS (`src/styles/tokens.ts`).

**Couleurs**
- Fond global `paper` `#F6F5F1` (blanc cassé chaud) · cartes `card` `#FFFFFF` · bordure `line` `#ECEAE4`
- Texte `ink` `#15140F` · secondaire `muted` `#6E6A60`
- Premium CTA `cream` `#F1E4C3` (Snap apply / Self Tape, souvent avec icône éclair) · or vif `gold` `#F2C200`
- Signal (notation, partout) : `signal-no` `#E0483D` · `signal-maybe` `#F4B400` · `signal-good` `#2BA36B` (sélectionné : fond `signal-good-bg` `#E7F6EE`)
- Score de match `match` `#16A34A` · liens `link` `#2563EB`

**Typo / formes**
- Beaucoup de petits labels **MAJUSCULES**, gris, large letter-spacing → classe util `.tech-label`
- Mono (IBM Plex Mono) `font-mono` pour timecodes / labels techniques
- Rayons : cartes `rounded-card` (18px) · boutons `rounded-btn` (12px) · pills `rounded-full`
- Ombres : `shadow-card`, `shadow-card-hover`, `shadow-phone`

**Composants réutilisables** (`src/components/ui/`, barrel `index.ts`) :
`Logo` (wordmark + mark 3 carrés jaune/bleu/rouge en SVG), `Button` (variants `primary`/`secondary`/`ghost`/`premium`),
`Card`, `Tag` (tones neutral/good/maybe/no/gold/cream/link), `Avatar`.
Utilitaire `cn()` dans `src/lib/cn.ts`.

**Couche "qualité démo"** (`src/components/`) :
- `Toast.tsx` — `ToastProvider` (monté dans `main.tsx`) + `useToast()`. Toasts non bloquants, bottom-center.
- `CommandPalette.tsx` — palette ⌘K (ouverte aussi via `openCommandPalette()` / event `lic:open-search`), résultats talents+projets cliquables.
- `PageTransition.tsx` — transition de route (utilisée avec `<AnimatePresence mode="wait">` dans les deux layouts, keyée par `pathname`).
- `Skeleton.tsx` — `Skeleton` + hook `useBriefLoading(ms)` (états de chargement Dashboard/Search).

⚠️ **Animations & onglet en arrière-plan** : framer-motion gèle les animations d'apparition (`opacity 0→1`) quand l'onglet est masqué (rAF throttlé) → contenu invisible. Tous les composants animés au montage (`PageTransition`, `Reveal` du pitch, `CommandPalette`, `Toast`, `CountUp`) utilisent un garde `document.visibilityState === 'visible'` : `initial={false}` si masqué → rendu direct à l'état final. Pour screenshoter un changement d'état (palette/toast) dans le preview headless, déclencher l'action puis `preview_resize` (force le repaint) avant `preview_screenshot`.

## Selection console & role review (Les Ombres de Midi)

- `data/selection.ts` — store localStorage-backed (`useSyncExternalStore`) des candidats par rôle.
  `CandidateStatus` inclut **`new`** (soumissions fraîches, pas encore notées) en plus du pipeline
  `no-go → shortlisted → callback → offer → cast` (label affiché du statut `no-go` : **"Reviewed"**,
  pas "No Go" — il regroupe tous les profils dont la vidéo a été revue mais pas promue). `LOCKED_COLUMNS`
  (= `{new}`) empêche le drag hors de cette colonne dans `SelectionConsole` — il faut noter le candidat
  (via `RoleReview`) pour qu'il en sorte (`rateCandidate` le bascule alors automatiquement vers
  `no-go`/`shortlisted` selon le score). Chaque candidat porte aussi des critères de fiche talent
  (`gender`, `experienceLevel`, `nationality`, `languages`) et `raterVotes` (vote individuel par membre
  de l'équipe, `team member id → signal`) — source unique pour les bulles "other ratings"
  (`deriveTeamRatings()`) et pour le filtre "Reviewed by". `useCandidatesForRoles(roleIds)` alimente une
  vue multi-rôles (tout le projet) sans appeler de hooks dans une boucle.
- `data/savedSearches.ts` — playlists de recherche multi-critères (localStorage), CRUD `saveSearch` /
  `deleteSearch` / `useSavedSearches(projectId)`. Le type `SavedSearchFilters` est la shape exacte de
  l'état de filtres de `SelectionConsole`.
- `studio/SelectionConsole.tsx` — **vue projet entière** (toutes les colonnes, tous les rôles), plus
  une fiche projet en tête (poster, synopsis, compteurs roles/submissions/shortlist/booked calculés en
  direct depuis les candidats) et une barre de recherche multi-critères (`FilterBar` : rôle, note
  good/maybe/no, score pondéré min/max, revu par, critères talent — genre/expérience/nationalité/langue
  —, champ texte libre) avec **Save search** → playlist et menu **Playlists** pour recharger/supprimer
  une recherche sauvegardée. Sous la barre de filtres : un **toolbar de vue** (`ViewTab` Kanban / List /
  Wall) + le bouton **Select multiple** (caché en vue Wall) → sélection multi-cartes + barre flottante en
  bas (Change status / Send a message, modales via `EditModal`).
  - **Kanban** (par défaut) : colonnes teintées (`COLUMN_TONE` : New gris, Offer vert, Cast jaune ;
    "Reviewed" reste neutre), bulles de review collective en bas à droite des cartes. Chaque en-tête de
    colonne a, en plus du compteur : un bouton **Select all** dans la colonne (visible seulement en mode
    sélection — `selectMany()`), un bouton **Watch** (ouvre `WatchModal` sur tous les candidats de cette
    colonne) et le bouton liste qui bascule en vue **List** filtrée sur cette seule colonne
    (`columnFocus`, chip "Viewing: …" avec ✕ pour revenir à tout).
  - **List** (`ListView`) : une ligne par candidat — photo, rôle (gras, au-dessus du nom), petits carrés
    colorés avec initiales par membre d'équipe (`deriveTeamRatings`), score pondéré, **statut éditable**
    (`StatusEditor`, dropdown → `moveCandidate`), et un bouton **Watch** par ligne. En tête de liste :
    **Select all** (mode sélection) + bouton **Watch** global pour toute la liste affichée.
  - **Wall** (`WallView`, repris de `studio/Wall.tsx`) : une carte par rôle avec la photo du profil
    retenu (Offer/Cast) ou un bouton **Select** qui bascule en List pré-filtrée sur ce rôle pour choisir.
  - **`WatchModal`** : pop-up plein-écran (clic en dehors = fermeture, retour à la vue d'origine) qui
    réutilise le lecteur `Player` de `Review.tsx` pour défiler les vidéos d'une liste de candidats
    (précédent/suivant) avec les 3 boutons de notation (No go / Maybe / Good match → `rateCandidate`)
    directement dans la pop-up.
  La flèche retour remonte toujours au Dashboard du projet (jamais à une fiche review). Le paramètre
  `?role=` (lien depuis Dashboard/Wall/RoleReview) pré-remplit juste le filtre rôle — il ne restreint
  plus la vue à un seul rôle.
- `studio/RoleReview.tsx` — fiche de review d'un candidat (même structure que la review Evermore dans
  `Review.tsx` : rating + étoiles, other ratings, AI scene analysis, feedback direct à l'acteur) avec un
  compteur **XX / YY** (position dans la file de candidats du rôle) à côté de la nav précédent/suivant.

## Audition Review Queue™ — vues (mémo v2, 10/11)

`/studio/casting/:id/review` s'ouvre en **List View** (`features/review/ReviewRow.tsx`) :
une ligne dense par audition, vignette vidéo d'abord (durée, lecture, aperçu muet au
survol), identité, contexte, état unseen/seen/waiting/decided, votes de l'équipe,
étiquettes, attribution, signal du feed (« Why this audition? » déplié dans la ligne)
et gestes Shortlist / Pass / Watch. **Grid View** (`ReviewCard`) au choix. Deux
contrôles indépendants : **View** (`ViewToggle`, mémorisée dans `localStorage`
`lic:review-queue:view` via `viewMode.ts`) et **Sort** (inchangé, Role seulement en
vue multi-rôles). Changer de vue garde tri, filtres, sélection et **position de
revue** (`cursor`, réaffichée au centre). Clavier en List : ↑↓/J K, Entrée = Watch,
X = sélection, S = shortlist.

## Projet : création et cycle de vie (PF3, CHG‑10, CHG‑12)

Un casting par projet (tables gardées, casting invisible à l'écran). **New project**
(`/studio/projects/new`, puis `/studio/projects/:id/setup?step=1|2|3`,
`studio/NewProjectPage.tsx`) : toujours un formulaire vierge, trois étapes
(The project · Roles · Review & publish). Draft dès qu'il a un Title, invisible
des talents ; « Continue setup » reprend à `projects.setup_step`. « Publish »
(`publish_project`) reste grisé avec la liste de `publish_missing()` ; chaque
rôle a « Publish now » ; un rôle non coché ou ajouté plus tard reste Draft
(`roles.published_at` null) jusqu'à « Publish role ». Duplicate
(`duplicate_project`) : nouveau Draft avec `duplicated_from`, l'origine intacte.
`casting-calls/new` redirige ici.

- **Un seul statut par projet** (`features/projects/lifecycle.ts`) : Draft
  (`draft`) · Live (`casting`) · Selection (`selection`) · Completed (`cast`) ·
  Archived. La **visibilité** est à part : Open (aucun badge) · 🔗 Unlisted ·
  🔒 Closed (`VisibilityBadge.tsx`). Le projet suit son casting
  (`project_follows_casting`) ; la deadline passée → Selection (cron
  `sweep_submission_deadlines`) ; End submissions / Reopen (nouvelle deadline)
  dans le casting header ; le dernier Cast → Completed et ferme les candidatures.
- **Fermer les candidatures ne tranche pour personne** : en Selection l'équipe
  décide. Les talents passés sont prévenus ensemble à Completed, ou à Archived
  (« will not move forward ») : `tell_passes_when_project_ends`.
- **Casting header** commun (`features/projects/ProjectHeader.tsx`) sur la
  Casting Room, l'Overview (onglets Roles, Team, Activity via `?tab=`) et le
  Wall (retour vers le projet) : statut, Edit project (`?edit=1`), Copy link
  (pas en Closed), View as talent, End/Reopen submissions, The Wall. Plus
  d'onglets Submissions/Shortlist/Callbacks : ils redirigent vers la Casting Room.
- Transition de page : `FrozenOutlet` (sinon la nouvelle page montait deux fois
  et un formulaire ouvert depuis un lien perdait sa saisie).

## The Wall (`/studio/projects/:id/wall`)

Le mur de casting d'un projet : une carte par rôle (`src/features/wall/`), en
**trois vues** (User Flow Production, S‑19), choisies par `?board=` :

- **Live** (défaut, tout le monde) : seuls les talents **Cast**. Dérivée des
  statuts (`v_wall_roles`) : le mur ne stocke jamais qui est casté.
- **My simulation** (`?board=mine`, moi seul) : `wall_selections`, une par rôle
  **et par personne**, écrite par `set_wall_selection()`. « Place on Wall » du
  lecteur de la Casting Room pose ici.
- **Scenarios** (`?board=<id>`, partagés, nommés) : « Share as scenario » copie
  ma simulation (`share_wall_scenario()`), `set_scenario_slot()` l'édite.
  Suppression : l'auteur ou un Project Admin.

Simuler et partager : tout le monde sauf les Viewers (`can_simulate`,
`canSimulate`). Une simulation porte le bandeau « Simulation » et des cartes en
pointillés, à l'écran, en présentation et à l'export, et **ne change jamais un
statut** : seul « Confirm casting » (Decider, après un callback) met un talent Cast.
Arrange : Project Admin ou Decider. Événements `WALL_SIMULATION_CHANGED`,
`SCENARIO_SHARED`, `CAST`. Démo : `npm run db:seed:wall` (série « Clem » :
simulation de Peter 5/8, un scénario partagé, Live = Julien). Tests :
`e2e/wall.spec.ts`, `order.test.ts`, `render.test.ts`.

- **Carte vide** : « Choose talent » (Casting Room filtrée sur le rôle) et les
  compteurs « N auditions · N shortlisted · N callbacks », chacun vers la
  Casting Room filtrée sur rôle + statut. **Carte pourvue** : photo, nom, menu ⌄,
  pas de compteurs. Pas de numéro de carte.
- **Menu ⌄** : Watch / Open in Casting Room partout ; Alternatives (Cast,
  Callback, Shortlisted d'abord) et Clear en simulation ; historique en Live
  (événements CAST et retours) et en Scenarios.
- **Images** : tirées de la self-tape dans le navigateur (`stills.ts`), bucket
  privé `tape-stills`. Pas d'image : fond neutre, jamais un headshot.
- **Export** (`render.ts`) : image, fond d'écran, impression/PDF A4/A3, et CSV
  avec les contacts (agence, agent) de la vue affichée.

## Self-tapes, cycle de vie, équipe

- **Self-tape** (`data/repositories/selftapes.ts`, `features/selftapes/queries.ts`,
  `components/upload/SelfTapePanel.tsx`, `components/upload/SelfTapeRecorder.tsx`) :
  **enregistrement caméra réel** (getUserMedia + MediaRecorder, décompte, minuteur, limite
  3 min, relecture, nouvelle prise) ou import de fichier — les deux finissent sur le même
  chemin d'upload. Le type est normalisé (`video/webm` sans le suffixe de codec) car le
  bucket ne connaît que les types de base. Postuler enchaîne directement sur la tape
  (`ApplyModal` étape 2). Testé headless avec la caméra factice de Chromium
  (`playwright.config.ts`). une tape = objet storage privé + `media_assets` +
  `self_tapes` rattachée à la candidature (c'est cette ligne qui autorise l'URL signée pour
  l'organisation qui review). Envoi avec progression réelle, remplacement sûr (la nouvelle
  d'abord, l'ancienne ensuite), suppression en deux temps. Panneau en lecture seule si la
  candidature est décidée ou le casting fermé.
- **Cycle de vie** (`features/castings/lifecycle.ts`) : `applyGate(role, casting)` est la
  **seule** règle qui dit si on peut postuler et sinon pourquoi (« Submissions are closed »,
  « This role is cast », « The deadline has passed »). Jamais de bouton Apply mort : on
  affiche la raison. Un acteur garde l'accès à son rôle/casting/projet après fermeture
  (migration `20260918090000`).
- **Équipe** : votes par membre avec **raison** (`candidate_reviews.comment`), couverture
  « X of Y teammates reviewed », notes internes. Les rôles d'organisation sont appliqués
  **en base** (migration `20260922090000` : `can_review_org`, `guard_application_status`
  côté production) et l'UI se contente de masquer/désactiver via `can()`.
- **Messagerie v2** : realtime (`features/messaging/useLiveMessaging.ts`, migration
  `20260918100000`), marqueur Sent/Read dérivé de `last_read_at`, fil contextuel
  (`getConversationContext`) qui renvoie vers l'audition ou le casting.

## i18n (EN / FR)

`src/lib/i18n/` — provider maison (pas de librairie) : clés plates namespacées
(`auditions.empty.title`), pluriels par suffixe `_one` / `_other`, interpolation
`{name}`, **repli sur l'anglais** quand une clé manque (et hors provider, pour
les tests unitaires) plutôt qu'afficher la clé. La langue est détectée au premier
passage (`navigator.language`), mémorisée dans `localStorage`, et pilote aussi
`<html lang>` **et** le formatage des dates (`currentLocale()` dans `lib/format`).
Sélecteur `components/LanguageSwitcher.tsx` sur l'auth, l'onboarding et l'app talent.

Couverture : **tout le parcours talent** — auth, onboarding, fil et publications,
appels à casting, fiche casting, candidature, auditions, self-tape (panneau +
enregistreur), messages, notifications, fiche profil, statuts et dates.
**Le studio reste en anglais** (les équipes de casting travaillent en anglais et
une console à moitié traduite se lirait plus mal). Les libellés partagés
(statuts, cycle de vie, complétion du profil) sont des **clés**, pas des phrases :
`ROLE_STAGE_KEY`, `CASTING_STATUS_KEY`, `applyGate().reason`, `CompletionItem.label`.

## Graphe social

Deux liens (`follows` entre profils, `organization_follows` vers une
organisation) **et des publications** (`posts` / `post_likes`), lisibles de tous
et écrits par soi seulement. Le fil entrelace trois natures d'objets par date :
casting publié, publication d'une personne, activité de ses propres
candidatures. Filtres **Réseau** (les gens suivis) et **Following** (les
productions suivies). Les candidatures ne sont jamais publiées — voir
`docs/SOCIAL_GRAPH.md`. Ce que ça change
concrètement : filtre **Following** dans le fil, bouton Suivre sur l'en-tête de
chaque publication avec le nombre d'abonnés, carte « Votre réseau » dans le
rail, et une notification (donc un e-mail) pour la production suivie. Les
compteurs viennent de la vue `v_profile_network` — jamais stockés, donc jamais
faux après une suppression en cascade. Les « saved talents » restent le
mécanisme privé de la production ; suivre est public et à l'initiative du
comédien.

## Contrôle technique des self-tapes

`lib/tapeCheck.ts` mesure dans le navigateur ce qui est mesurable — cadrage,
définition, durée, lumière (luminance Rec. 601 sur trois images), présence
d'une piste audio — et applique des règles explicites et pondérées
(`components/upload/TapeCheckCard.tsx` les affiche une par une, avec la valeur
mesurée). Stocké dans `tape_checks` au moment de l'envoi, visible du comédien
**et** de la production. Ce qui n'a pas pu être mesuré reste `null` et ne compte
pas dans la note.
**Ce n'est pas un avis sur le jeu** : ça, c'est la couche IA ci-dessous, et elle
écrit dans sa propre table.

## Lecture IA d'une self-tape

Bouton dans la review d'un candidat. Six images clés sont extraites **dans le
navigateur** de la personne qui review (`crossOrigin='anonymous'`, sinon le
canvas est teinté par l'URL signée) : la vidéo ne transite pas et la requête
pèse six JPEG. La production saisit les **traits de jeu** à évaluer ; le rôle et
ses consignes partent avec. `supabase/functions/review-tape` appelle **Gemini**
(`gemini-2.5-flash`, secret `GEMINI_API_KEY`, `GEMINI_MODEL` pour en changer) et
**écrit elle-même** le verdict dans `tape_ai_reviews` avec la clé service role —
un avis d'IA ne peut pas être forgé depuis le navigateur.
Deux réglages qui comptent : `responseSchema` (réponse exploitable, pas de
parsing au petit bonheur) et `thinkingConfig.thinkingBudget = 0` — sinon la
réflexion du modèle consomme tout le budget de sortie et la réponse revient
vide. L'écran n'affiche **jamais une note sans sa justification**, et le modèle
répond « pas lisible sur des images fixes » quand c'est le cas (l'ironie, par
exemple, passe par la voix).

Le prompt fait jouer au modèle un **directeur de casting chevronné**, parce
qu'une note chiffrée n'aide personne à choisir : il rend un avis argumenté, puis
ce qu'il ferait du comédien (`recommendation` : callback / maybe / pass) et
l'ajustement qu'il demanderait pour une seconde prise (`direction`). Garde-fous
du prompt : juger le jeu et jamais le physique, la couleur de peau, le corps ou
l'âge ; citer l'image qui justifie chaque note ; dire « pas lisible sur des
images fixes » plutôt que deviner ; et si personne n'est à l'image (mauvais
fichier, capture d'écran), le dire et recommander `pass` au lieu d'inventer des
traits pour avoir quelque chose à noter — vérifié en direct sur une vraie tape.
La décision reste humaine : les votes et les notes de l'équipe font foi.

## Architecture d'intelligence

> On n'automatise pas le jugement. On optimise l'attention.

`docs/INTELLIGENCE.md` pour le détail. La chaîne : **Workflow → Signal → Mémoire
→ Contexte → Feed d'attention → Décision humaine**, et elle est dérivée de ce
qui existait — aucune table nouvelle pour la mémoire.

- **Signal** : `events` était déjà le magasin de faits ; ce qui manquait c'était
  l'**attention** (`record_review_engagement`, `record_profile_view` →
  `AUDITION_OPENED/VIEWED/COMPLETED/REWATCHED`, `PROFILE_VIEWED`). Les deux RPC
  vérifient l'appartenance : de l'attention fabriquée empoisonnerait la mémoire.
- **Mémoire propre** : `v_talent_memory` (ce que *cette* production se rappelle)
  et `v_production_memory` (son rythme), deux vues `security_invoker` — donc
  cloisonnées sans qu'aucun filtre n'ait à être écrit.
- **Talent Graph™** (`talent_graph(uuid[])`) : la trajectoire **inter-productions**
  — combien de productions distinctes ont shortlisté / rappelé / casté, par année.
  Trois règles non négociables : **des entiers comptés jamais un score**, **jamais
  l'identité des autres productions**, **jamais visible du talent**. Les trois
  sont verrouillées par des tests.
- **Production Graph™** (`v_production_graph`) : l'écart entre le critère écrit
  et le critère appliqué (âge de jeu, langues). Ne mesure **pas** genre, origine
  ni nationalité — une telle statistique devient une consigne.
- **Discovery Signal** (`discovery_signal(casting)`) : huit vérifications sur le
  **dossier**, jamais sur la personne. `ready` / `partial` / `thin` + les
  vérifications nommées. Ce qui n'est pas vérifiable reste `null` et sort du
  dénominateur. ⚠️ L'« écho au brief » est un recoupement **lexical**, pas
  sémantique — nommé ainsi partout, remplaçable par pgvector.
- **Feed** : `intelligence_feed(casting)` rend **trois bandes** — Priority review
  / Discovery / All applicants — et les **raisons** de chacune sous forme de
  `{ code, faits }`. Pas de score, pas de pourcentage de correspondance, pas de
  tri du meilleur au moins bon : le moteur range **le travail**, pas les gens.
  L'ordre interne est celui de l'attente (deadline puis ancienneté), jamais un
  attribut du comédien. Discovery existe pour contrer un effet du produit
  lui-même : la mémoire, seule, se referme sur les visages connus. Aucune
  candidature n'est jamais masquée.
- **Explications** : la base ne renvoie jamais de phrase, `reasons.ts` rédige à
  partir des nombres. La raison *est* la règle — pas un habillage posé après coup.
- ⚠️ Les gestes de revue sont **invisibles du comédien** (policy `events` +
  `export_my_data`) : ce sont des données de délibération, et un « vu à 21 h 14 »
  sur une décision de carrière ferait hésiter une équipe à revoir une tape.
- Tout est du SQL déterministe, **aucun appel de modèle par candidature**.
  `intelligence_settings` porte les seuils et `engine_version`, que chaque ligne
  du feed embarque.

Vérifié par `e2e/intelligence.spec.ts` (cloisonnement, invisibilité de
l'attention, exhaustivité de la liste, remontée d'un inconnu) et
`src/features/intelligence/reasons.test.ts` (les phrases gardent leurs chiffres
et ne qualifient jamais une personne).

## E-mails (ce qui sort de l'app)

`notifications` → `email_outbox` (rendu + conservé) → `pg_net` vers un
fournisseur HTTP → `reconcile_email_outbox()` (cron chaque minute) qui relit la
réponse. Sans clé configurée, la ligne passe en `skipped` avec la raison : rien
ne prétend avoir été envoyé. L'opt-out `profiles.email_notifications` est lu par
le trigger ; l'interrupteur est sur l'écran Notifications des deux surfaces.
Le dernier kilomètre est `supabase/functions/send-email` (Edge Function) qui
parle **SMTP** à un serveur que l'équipe possède déjà : Supabase n'a pas d'API
d'envoi, son mailer ne couvre que l'auth et est plafonné à 2 e-mails/heure.
Les secrets (`email_provider_url`, `email_api_key`, `email_from`, `app_base_url`)
vivent dans **Supabase Vault**, les identifiants SMTP dans les secrets de la
fonction. `npm run email:setup` branche tout d'un coup, `npm run email:status`
montre la file. Détails : `docs/DATABASE.md`.

## Déploiement

Production : **https://lic-demo-omega.vercel.app** (compte Vercel `joshtt0127`,
projet `lic-demo`). ⚠️ `letitcast-demo.vercel.app` **n'est pas à nous** — c'est
le déploiement du dépôt d'origine, et il a longtemps été documenté ici par
erreur. Le déploiement est **manuel** (`vercel --prod`) : le workflow GitHub est
verrouillé sur `danohayon-create/lic-demo`, donc un push sur le fork ne déploie
rien. `vercel.json` fait le rewrite SPA — sans lui, ouvrir
`/talent/auditions` ou un lien de casting partagé renverrait un 404.
`.vercelignore` exclut `.env*`, `supabase/`, `scripts/`, `e2e/` : la clé
`service_role` ne quitte jamais la machine. Seules `VITE_SUPABASE_URL` et
`VITE_SUPABASE_ANON_KEY` sont dans le build, et elles sont publiques par nature.
`site_url`, `uri_allow_list` (Supabase Auth) et `app_base_url` (Vault, liens des
e-mails) pointent sur cette URL.

## Audits (garde-fous, à relancer après une passe UI)

`npm run audit:ui` — contrôles morts (bouton sans action, lien vide) et écrans qui lisent le
serveur sans état de chargement / d'erreur / vide.
`npm run audit:responsive` — 6 largeurs × toutes les routes montées : débordement, éléments
qui sortent, cibles tactiles < 32px, contenu coupé.
`npm run audit:radius` — coins carrés ou rayons trop timides sur les surfaces réelles.

## Conventions

- Alias d'import **`@/`** → `src/` (configuré dans `vite.config.ts` + `tsconfig.json`).
- Composants en PascalCase, un dossier par surface (`studio/`, `app/`).
- Préférer les classes Tailwind ; n'utiliser `tokens.ts` que là où une valeur brute est requise (recharts, SVG inline…).
- Médias / vidéos factices : à placer dans `public/` (assets sources disponibles dans le repo voisin `LetitCast/assets`).

## État d'avancement

✅ **Socle** : stack, design system, composants, routing, cadre téléphone.
✅ **Données** : fixtures réelles de l'annexe dans `src/data/` (talents, équipe, projets/rôles, auditions, feed, sides, scene analysis, search, discover).
✅ **Studio** (`/studio/*`) : Home/Feed, Dashboard "Wall", Talent Recruiter (search), LIC Player (review).
✅ **Talent** (`/app/*`) : Discover, Casting detail, Self-tape (webcam réelle + fallback), Auditions, Profile.
✅ **Pitch** (`/pitch`) : landing scroll-driven (progress bar, reveals, compteurs animés, Skip intro, CTA → /studio & /app).
✅ **Finition** : transitions de page, toasts, palette ⌘K, skeletons, micro-interactions, tour complet sans bouton mort.

App complète et navigable de bout en bout : `/pitch → /studio (feed→dashboard→review→search) → /app (discover→casting→selftape→auditions→profile)`.
