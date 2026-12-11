import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, ArrowRight, Check, CircleAlert, Inbox, LoaderCircle, X } from 'lucide-react'
import { useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger'
}

export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} {...props} className={`button button-${variant} ${className}`} />
}

export function IconButton({ label, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button {...props} type="button" className={`icon-button ${className}`} aria-label={label} title={label} />
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'blue' | 'amber' | 'danger' }) {
  return <span className={`badge badge-${tone}`}><span aria-hidden="true" />{children}</span>
}

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</header>
}

export function Empty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Inbox size={23} /></span><h2>{title}</h2><p>{description}</p>{action}</div>
}

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return <div className="loading" role="status"><LoaderCircle className="animate-spin" size={20} /> {label}</div>
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof Error ? error.message :
    typeof error === 'string' ? error : 'Ocorreu um erro ao concluir a operação.'
  return <p className="error-text" role="alert"><CircleAlert size={16} />{message}</p>
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="success-text" role="status"><Check size={16} />{children}</p>
}

export function Modal({ title, description, onClose, children, wide = false, drawer = false, sidePanel = false }: {
  title: string; description: string; onClose: () => void; children: ReactNode; wide?: boolean; drawer?: boolean; sidePanel?: boolean
}) {
  const returnFocus = useRef<HTMLElement | null>(null)
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay" />
      <Dialog.Content className={`modal${wide ? ' modal-wide' : ''}${drawer ? ' modal-drawer' : ''}${sidePanel ? ' modal-side-panel' : ''}`}
        onOpenAutoFocus={() => {
          if (sidePanel && document.activeElement instanceof HTMLElement) returnFocus.current = document.activeElement
        }} onCloseAutoFocus={event => {
        if (document.activeElement !== document.body) return
        const focusTarget = returnFocus.current?.isConnected ? returnFocus.current :
          document.querySelector<HTMLElement>('[data-modal-return], .page-heading button, main')
        focusTarget?.focus()
        event.preventDefault()
      }}>
        <div className="modal-header">
          <div><Dialog.Title>{title}</Dialog.Title><Dialog.Description>{description}</Dialog.Description></div>
          <Dialog.Close asChild><IconButton label="Fechar"><X size={19} /></IconButton></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{error && <small role="alert">{error}</small>}</label>
}

export function FormFooter({ onClose, pending, submit = 'Salvar alterações' }: { onClose: () => void; pending: boolean; submit?: string }) {
  return <div className="form-footer">
    <Button variant="outline" onClick={onClose}>Cancelar</Button>
    <Button type="submit" disabled={pending}>{pending ? 'Salvando…' : submit}</Button>
  </div>
}

/** Confirmação de uma ação que retira algo da operação (arquivar, cancelar). */
export function ConfirmDialog({ title, description, confirm, pending, error, onConfirm, onClose }: {
  title: string; description: string; confirm: string; pending: boolean; error?: unknown; onConfirm: () => void; onClose: () => void
}) {
  return <Modal title={title} description={description} onClose={() => { if (!pending) onClose() }}>
    <div className="form-body">
      <ErrorText error={error} />
      <div className="form-footer">
        <Button variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button>
        <Button variant="danger" onClick={onConfirm} disabled={pending}>{pending ? 'Aguarde…' : confirm}</Button>
      </div>
    </div>
  </Modal>
}

export function LinkButton({ to, children, back = false }: { to: string; children: ReactNode; back?: boolean }) {
  return <Link className="text-link" to={to}>{back && <ArrowLeft size={16} />}{children}{!back && <ArrowRight size={16} />}</Link>
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('pt-BR')).join('')
}

export function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim()
}
