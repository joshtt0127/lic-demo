import { useState, type ReactNode } from 'react'
import { useOutlet } from 'react-router-dom'
import { motion } from 'framer-motion'

/**
 * Per-route enter/exit transition. Wrap an Outlet's content keyed by pathname
 * inside an <AnimatePresence mode="wait">.
 *
 * Guard: if the document isn't visible at mount (e.g. a backgrounded tab where
 * requestAnimationFrame is throttled), we skip the entrance so content never
 * gets stuck at opacity 0. Real, foreground users always see the animation.
 */
export function PageTransition({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  const visible = typeof document === 'undefined' || document.visibilityState === 'visible'
  return (
    <motion.div
      className={className}
      initial={visible ? { opacity: 0, y: 10 } : false}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}

/**
 * The routed page, frozen for the page that leaves. A bare <Outlet /> inside an
 * exiting <PageTransition> renders the *new* route during the exit, then the
 * new page mounts a second time: anything typed in that first ~200 ms (a form
 * opened from a link) was silently wiped. `useOutlet()` captured per key keeps
 * the leaving page on screen and mounts the new one once.
 */
export function FrozenOutlet() {
  const outlet = useOutlet()
  const [frozen] = useState(outlet)
  return frozen
}
