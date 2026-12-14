import { useSyncExternalStore } from 'react'

export type ReviewView = 'list' | 'grid' | 'board'

const KEY = 'lic:review-queue:view'
const listeners = new Set<() => void>()

function read(): ReviewView {
  try {
    const stored = localStorage.getItem(KEY)
    return stored === 'grid' || stored === 'board' ? stored : 'list'
  } catch {
    return 'list'
  }
}

/**
 * La vue préférée (List par défaut, Grid au choix), mémorisée d'une session à
 * l'autre et indépendante du tri : changer de vue ne touche ni l'ordre, ni les
 * filtres, ni la sélection.
 */
export function useReviewView(): [ReviewView, (view: ReviewView) => void] {
  const view = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      const onStorage = (event: StorageEvent) => event.key === KEY && listener()
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(listener)
        window.removeEventListener('storage', onStorage)
      }
    },
    read,
    (): ReviewView => 'list',
  )
  const set = (next: ReviewView) => {
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* navigation privée : la vue vaut pour la session */
    }
    listeners.forEach((listener) => listener())
  }
  return [view, set]
}
