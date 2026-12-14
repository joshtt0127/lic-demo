import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Button } from '@/components/ui'
import { EditModal } from '@/components/EditModal'
import { useT } from '@/lib/i18n'

const VIEW = 280
const OUTPUT = 640

/**
 * CHG‑20 : recadrage après import. Un cadre carré (l'avatar est rond), on fait
 * glisser l'image et on zoome ; la sortie est un JPEG carré de 640 px.
 */
export function PhotoCropper({ file, onCancel, onDone }: { file: File; onCancel: () => void; onDone: (cropped: File) => void }) {
  const t = useT()
  const [url] = useState(() => URL.createObjectURL(file))
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const image = useRef<HTMLImageElement>(null)

  useEffect(() => () => URL.revokeObjectURL(url), [url])

  // À zoom 1, le petit côté remplit le cadre.
  const base = natural ? VIEW / Math.min(natural.w, natural.h) : 1
  const scale = base * zoom
  const width = (natural?.w ?? 0) * scale
  const height = (natural?.h ?? 0) * scale
  const clamp = (value: { x: number; y: number }) => ({
    x: Math.min(0, Math.max(VIEW - width, value.x)),
    y: Math.min(0, Math.max(VIEW - height, value.y)),
  })

  // Recentrer quand l'image arrive ou que le zoom change.
  useEffect(() => {
    if (!natural) return
    setOffset((current) => clamp(current.x === 0 && current.y === 0 ? { x: (VIEW - width) / 2, y: (VIEW - height) / 2 } : current))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural, zoom])

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y }
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    setOffset(clamp({ x: drag.current.ox + event.clientX - drag.current.x, y: drag.current.oy + event.clientY - drag.current.y }))
  }

  function save() {
    const element = image.current
    if (!element || !natural) return
    const canvas = document.createElement('canvas')
    canvas.width = OUTPUT
    canvas.height = OUTPUT
    const sourceSize = VIEW / scale
    canvas
      .getContext('2d')
      ?.drawImage(element, -offset.x / scale, -offset.y / scale, sourceSize, sourceSize, 0, 0, OUTPUT, OUTPUT)
    canvas.toBlob((blob) => blob && onDone(new File([blob], 'photo.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.9)
  }

  return (
    <EditModal open title={t('photo.cropTitle')} onClose={onCancel}>
      <div className="flex flex-col items-center gap-4">
        <div
          role="img"
          aria-label={t('photo.cropArea')}
          className="relative cursor-grab touch-none overflow-hidden rounded-card bg-ink active:cursor-grabbing"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
        >
          <img
            ref={image}
            src={url}
            alt=""
            draggable={false}
            onLoad={(event) => setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
            className="pointer-events-none absolute max-w-none select-none"
            style={{ width, height, left: offset.x, top: offset.y }}
          />
          <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(0,0,0,0.45)]" />
        </div>
        <label className="flex w-full max-w-[280px] items-center gap-3 text-[13px] text-muted">
          {t('photo.zoom')}
          <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} className="flex-1 accent-ink" />
        </label>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onCancel}>
            {t('photo.cancel')}
          </Button>
          <Button onClick={save} disabled={!natural}>
            {t('photo.useThis')}
          </Button>
        </div>
      </div>
    </EditModal>
  )
}
