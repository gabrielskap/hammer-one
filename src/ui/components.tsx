import { ArrowLeft, ArrowRight, Check, CircleAlert, Inbox, LoaderCircle } from 'lucide-react'
import { type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Modal, ModalClose } from './Modal'

export { Modal, ModalClose } from './Modal'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger'
  loading?: boolean
}

export function Button({ variant = 'primary', className = '', type = 'button', loading, disabled, children, ...props }: ButtonProps) {
  return <button type={type} {...props} disabled={disabled || loading} aria-busy={loading || props['aria-busy']}
    className={`button button-${variant} ${className}`}>
    {loading && <LoaderCircle className="animate-spin motion-reduce:animate-none" size={16} aria-hidden="true" />}
    {children}
  </button>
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

export function Field({ label, error, className = '', children }: {
  label: string; error?: string; className?: string; children: ReactNode
}) {
  return <label className={`field ${className}`}><span>{label}</span>{children}{error && <small role="alert">{error}</small>}</label>
}

/** Dentro de Modal, passe como footer. Informe onClose para uso em formulários inline. */
export function FormFooter({ onClose, pending, submit = 'Salvar alterações' }: { onClose?: () => void; pending: boolean; submit?: string }) {
  const cancel = <Button variant="outline" onClick={onClose} disabled={pending}>Cancelar</Button>
  const save = <Button type="submit" loading={pending}>{pending ? 'Salvando…' : submit}</Button>
  return onClose
    ? <div className="form-footer">{cancel}{save}</div>
    : <><ModalClose asChild>{cancel}</ModalClose>{save}</>
}

/** Confirmação de uma ação. Use destructive para ações como arquivar ou descartar. */
export function ConfirmDialog({ title, description, message, confirm, pending, destructive = true, error, onConfirm, onClose }: {
  title: string; description?: string; message?: string; confirm: string; pending?: boolean; destructive?: boolean
  error?: unknown; onConfirm: () => void; onClose: () => void
}) {
  return <Modal title={title} description={description} size="sm" pending={pending} onClose={onClose}
    indicator={destructive && <CircleAlert className="modal-danger-indicator" size={23} aria-hidden="true" />}
    footer={<>
      <ModalClose asChild><Button variant="outline" autoFocus disabled={pending}>Cancelar</Button></ModalClose>
      <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} loading={pending}>
        {pending ? 'Aguarde…' : confirm}
      </Button>
    </>}>
    {message && <p>{message}</p>}
    {error != null && <ErrorText error={error} />}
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
