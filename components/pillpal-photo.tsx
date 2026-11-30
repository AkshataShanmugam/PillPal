'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

type LightboxState = { src: string; alt: string } | null

export function usePhotoLightbox() {
  const [lightbox, setLightbox] = useState<LightboxState>(null)
  return {
    lightbox,
    openLightbox: (src: string, alt: string) => setLightbox({ src, alt }),
    closeLightbox: () => setLightbox(null),
  }
}

type MedicinePhotoButtonProps = { src: string; alt: string; className?: string; onOpen: (src: string, alt: string) => void }

export function MedicinePhotoButton({ src, alt, className, onOpen }: MedicinePhotoButtonProps) {
  return (
    <button type="button" className="pp-photo-trigger" aria-label={`View larger photo of ${alt}`} onClick={(event) => { event.stopPropagation(); onOpen(src, alt) }}>
      <img className={className} src={src} alt={alt} />
    </button>
  )
}

export function PhotoLightbox({ lightbox, onClose }: { lightbox: LightboxState; onClose: () => void }) {
  useEffect(() => {
    if (!lightbox) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lightbox, onClose])

  if (!lightbox) return null
  return (
    <div className="pp-lightbox" role="dialog" aria-modal="true" aria-label={lightbox.alt} onClick={onClose}>
      <button type="button" className="pp-lightbox-close" aria-label="Close photo" onClick={onClose}><X /></button>
      <img className="pp-lightbox-image" src={lightbox.src} alt={lightbox.alt} onClick={(event) => event.stopPropagation()} />
    </div>
  )
}
