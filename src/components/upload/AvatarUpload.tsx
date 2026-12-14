import { useEffect, useRef, useState } from 'react'
import { Camera, Trash2, Upload, Video } from 'lucide-react'
import { Button, Spinner } from '@/components/ui'
import { EditModal } from '@/components/EditModal'
import { useAuth } from '@/features/auth/AuthProvider'
import { useT } from '@/lib/i18n'
import { PhotoCropper } from './PhotoCropper'
import { FileDropzone, UploadProgress } from '@/components/upload/FileDropzone'
import { useMediaMutations, useUpdateAccountProfile } from '@/features/talent/queries'
import { track } from '@/lib/analytics'
import { errorMessage } from '@/lib/supabase'
import { RULES } from '@/lib/storage'

/**
 * Profile photo, as drawn in the onboarding design: the round preview on the
 * left, the upload tile on the right.
 *
 * Uploads to storage, records a `media_assets` row, then points
 * `profiles.avatar_url` at it — the avatar is read back from the profile, so it
 * survives a refresh and shows up in the app shell straight away.
 *
 * CHG‑20 : la photo Gravatar de l'adresse est posée d'office si elle existe
 * (modifiable), « Take a photo » ouvre la caméra, et on peut glisser-déposer
 * ou coller une image. Chaque photo enregistre `profile_photo_set` et sa source.
 */

type PhotoSource = 'upload' | 'camera' | 'paste' | 'gravatar'

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** La photo Gravatar de cette adresse, ou null. Gravatar accepte le hash SHA‑256 de l'email. */
async function gravatarFile(email: string): Promise<File | null> {
  try {
    const hash = await sha256(email.trim().toLowerCase())
    const response = await fetch(`https://www.gravatar.com/avatar/${hash}?s=400&d=404`)
    if (!response.ok) return null
    const blob = await response.blob()
    return new File([blob], 'gravatar.jpg', { type: blob.type || 'image/jpeg' })
  } catch {
    return null
  }
}
export function AvatarUpload({
  profileId,
  avatarUrl,
  name,
  onUploaded,
}: {
  profileId: string
  avatarUrl: string | null
  name: string
  onUploaded?: (url: string) => void
}) {
  const media = useMediaMutations(profileId)
  const updateProfile = useUpdateAccountProfile(profileId)
  const [percent, setPercent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const busy = percent !== null || updateProfile.isPending
  const { user } = useAuth()
  const t = useT()
  const [camera, setCamera] = useState(false)
  const [cropping, setCropping] = useState<{ file: File; source: PhotoSource } | null>(null)
  const [fromGravatar, setFromGravatar] = useState(false)

  // Gravatar d'office : une seule fois, seulement sans photo, et jamais après
  // qu'on l'a retirée (sinon « Remove photo » ne tiendrait pas une visite).
  const declinedKey = `lic:gravatar-declined:${profileId}`
  const triedGravatar = useRef(false)
  useEffect(() => {
    if (avatarUrl || !user?.email || triedGravatar.current) return
    triedGravatar.current = true
    if (localStorage.getItem(declinedKey)) return
    void gravatarFile(user.email).then(async (file) => {
      if (!file) return
      await handleFile(file, 'gravatar')
      setFromGravatar(true)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarUrl, user?.email])

  // Coller une image (⌘V) tant que ce bloc est à l'écran.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith('image/'))
      if (file && !busy && !cropping) setCropping({ file, source: 'paste' })
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  async function handleFile(file: File, source: PhotoSource = 'upload') {
    setError(null)
    setPercent(0)
    try {
      const asset = await media.upload.mutateAsync({ kind: 'avatar', file, onProgress: setPercent })
      await updateProfile.mutateAsync({ avatar_url: asset.url })
      track('media_uploaded', { kind: 'avatar' })
      track('profile_photo_set', { source })
      onUploaded?.(asset.url)
    } catch (uploadError) {
      setError(errorMessage(uploadError, 'Could not upload your photo'))
    } finally {
      setPercent(null)
    }
  }

  async function handleRemove() {
    setError(null)
    try {
      await updateProfile.mutateAsync({ avatar_url: null })
      localStorage.setItem(declinedKey, '1')
      setFromGravatar(false)
    } catch (removeError) {
      setError(errorMessage(removeError, 'Could not remove your photo'))
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-5">
        <span className="relative flex h-[104px] w-[104px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E9E7E1] text-muted">
          {avatarUrl ? (
            <img src={avatarUrl} alt={name} className="h-full w-full object-cover" />
          ) : (
            <Camera className="h-7 w-7" />
          )}
          {busy && (
            <span className="absolute inset-0 flex items-center justify-center bg-ink/50 text-white">
              <Spinner className="h-5 w-5" />
            </span>
          )}
        </span>

        <FileDropzone
          kind="avatar"
          ariaLabel={t('photo.uploadAria')}
          onFile={(file) => setCropping({ file, source: 'upload' })}
          onError={setError}
          disabled={busy}
          bare
          className="min-w-[240px] flex-1"
        >
          <span className="flex w-full flex-col items-center gap-1 rounded-field bg-[#F1F0EB] px-6 py-5 transition-colors hover:bg-[#EAE8E2]">
            <span className="inline-flex items-center gap-2 text-[15px] font-bold text-ink">
              <Upload className="h-[18px] w-[18px]" />
              {avatarUrl ? t('photo.replace') : t('photo.upload')}
            </span>
            <span className="text-[13px] text-muted">{RULES.avatar.label}</span>
          </span>
        </FileDropzone>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" icon={<Video className="h-3.5 w-3.5" />} disabled={busy} onClick={() => setCamera(true)}>
          {t('photo.take')}
        </Button>
        <span className="text-[12.5px] text-muted">{t('photo.orDrop')}</span>
      </div>
      {fromGravatar && <p className="text-[12.5px] text-muted">{t('photo.gravatar')}</p>}

      {cropping && (
        <PhotoCropper
          file={cropping.file}
          onCancel={() => setCropping(null)}
          onDone={(cropped) => {
            const source = cropping.source
            setCropping(null)
            void handleFile(cropped, source)
          }}
        />
      )}

      {camera && (
        <CameraCapture
          onClose={() => setCamera(false)}
          onPhoto={(file) => {
            setCamera(false)
            void handleFile(file, 'camera')
          }}
        />
      )}

      {percent !== null && <UploadProgress percent={percent} />}
      {error && <p className="text-xs font-medium text-signal-no">{error}</p>}

      {avatarUrl && !busy && (
        <button
          type="button"
          onClick={handleRemove}
          className="inline-flex h-9 items-center gap-1.5 self-start rounded-btn px-2 text-[13px] font-medium text-muted transition-colors hover:bg-signal-no/10 hover:text-signal-no"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t('photo.remove')}
        </button>
      )}
    </div>
  )
}

/** « Take a photo » : la caméra du téléphone ou la webcam, une image, et c'est tout. */
function CameraCapture({ onClose, onPhoto }: { onClose: () => void; onPhoto: (file: File) => void }) {
  const t = useT()
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user', width: 720, height: 720 }, audio: false })
      .then((media) => {
        stream = media
        if (video.current) {
          video.current.srcObject = media
          void video.current.play().then(() => setReady(true))
        }
      })
      .catch(() => setError(t('photo.cameraOff')))
    return () => stream?.getTracks().forEach((track) => track.stop())
  }, [])

  function shoot() {
    const element = video.current
    if (!element) return
    const size = Math.min(element.videoWidth, element.videoHeight)
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    // Carré centré : un avatar est rond, autant cadrer tout de suite.
    canvas
      .getContext('2d')
      ?.drawImage(element, (element.videoWidth - size) / 2, (element.videoHeight - size) / 2, size, size, 0, 0, size, size)
    canvas.toBlob((blob) => blob && onPhoto(new File([blob], 'camera.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.9)
  }

  return (
    <EditModal open title={t('photo.take')} onClose={onClose}>
      <div className="flex flex-col items-center gap-4">
        {error ? (
          <p className="text-sm text-signal-no">{error}</p>
        ) : (
          <video ref={video} muted playsInline className="aspect-square w-full max-w-sm rounded-card bg-ink object-cover" />
        )}
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t('photo.cancel')}
          </Button>
          <Button onClick={shoot} disabled={!ready} icon={<Camera className="h-4 w-4" />}>
            {t('photo.shoot')}
          </Button>
        </div>
      </div>
    </EditModal>
  )
}
