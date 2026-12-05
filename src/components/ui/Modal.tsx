import { type ReactNode, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
interface ModalProps { open: boolean; onClose: () => void; title?: string; children: ReactNode; className?: string }
export function Modal({ open, onClose, title, children, className }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const overflow = document.body.style.overflow
    if (open) { if (!dialog.open) dialog.showModal(); document.body.style.overflow = 'hidden' }
    else if (dialog.open) dialog.close()
    return () => { document.body.style.overflow = overflow; if (dialog.open) dialog.close() }
  }, [open])
  return createPortal(<dialog ref={ref} aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : 'Dialog'} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose() } }} className={cn('w-[calc(100%-32px)] max-w-md max-h-[85dvh] overflow-y-auto m-auto rounded-2xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-card-lg p-6 backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm', className)}>
    <div className="flex items-center justify-between gap-4 mb-5"><h2 id={titleId} className="text-lg font-display font-semibold">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></div>{children}
  </dialog>, document.body)
}
