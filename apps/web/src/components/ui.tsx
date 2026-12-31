import { useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react'
import { X, AlertCircle, CheckCircle2, LoaderCircle, type LucideIcon } from 'lucide-react'
import { useWorkspace } from '../lib/workspace'

export function Button({ children, onClick, variant = 'secondary', icon: Icon, disabled = false, type = 'button' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost'; icon?: LucideIcon; disabled?: boolean; type?: 'button' | 'submit'
}) {
  return <button type={type} className={'button button-' + variant} onClick={onClick} disabled={disabled}>{Icon && <Icon size={16} aria-hidden="true" />}{children}</button>
}
export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={'panel ' + className}>{children}</section>
}
export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={27} strokeWidth={1.5} aria-hidden="true" /></div>
    <h3>{title}</h3><p>{description}</p>{action && <div className="empty-action">{action}</div>}</div>
}
export function PageHeading({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description: string; actions?: ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>{actions && <div className="page-actions">{actions}</div>}</div>
}
export function Modal({ title, description, children, onClose }: { title: string; description?: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [])
  return <dialog ref={ref} className="modal" onCancel={onClose} aria-labelledby="modal-title" onClick={e => {
    if (e.target === e.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect()
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) onClose()
    }
  }}>
    <div className="modal-header"><div><h2 id="modal-title">{title}</h2>{description && <p>{description}</p>}</div>
      <button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></div>{children}
  </dialog>
}
export function AsyncForm({ children, onSubmit, submitLabel, onClose }: { children: ReactNode; onSubmit: (data: FormData) => Promise<void>; submitLabel: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true); setError('')
    try { await onSubmit(data); onClose() }
    catch (reason: unknown) { setError(reason instanceof Error ? reason.message : 'Operation failed') }
    finally { setBusy(false) }
  }
  return <form onSubmit={submit} className="modal-form">{children}
    {error && <div className="form-error" role="alert"><AlertCircle size={16} />{error}</div>}
    <div className="modal-actions"><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</Button></div>
  </form>
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return <span className="tooltip-wrap">{children}<span className="tooltip" role="tooltip">{label}</span></span>
}
export function Toasts() {
  const { notices, dismiss } = useWorkspace()
  return <div className="toast-stack" aria-live="polite">{notices.map(n => <div className={'toast toast-' + n.tone} key={n.id}>
    {n.tone === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
    <span>{n.message}</span><button className="icon-button" onClick={() => dismiss(n.id)} aria-label="Dismiss notification"><X size={15} /></button>
  </div>)}</div>
}
export function Loading() {
  return <div className="state-screen" role="status"><LoaderCircle className="spin" size={28} /><h2>Opening workspace</h2><p>Initializing the local workspace and Rust core.</p></div>
}
