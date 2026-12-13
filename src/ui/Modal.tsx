import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { createContext, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl'

export interface ModalProps {
  title: string
  description?: string
  /** Ícone, avatar ou indicador de estado que contextualiza o título. */
  indicator?: ReactNode
  badges?: ReactNode
  size?: ModalSize
  placement?: 'center' | 'right' | 'navigation'
  pending?: boolean
  onClose: () => void
  /** Propriedades do formulário que envolve o corpo e o rodapé, inclusive onSubmit. */
  form?: ComponentPropsWithoutRef<'form'>
  /** Rotula e torna focável a área rolável de um diálogo de leitura. */
  bodyLabel?: string
  footer?: ReactNode
  children: ReactNode
}

export const ModalPortalContext = createContext<HTMLDivElement | null>(null)
export const ModalClose = Dialog.Close

/** Renderize quando a janela estiver aberta. Use footer para ações que devem permanecer visíveis. */
export function Modal({
  title, description, indicator, badges, size = 'md', placement = 'center', pending, onClose, form, bodyLabel, footer, children,
}: ModalProps) {
  const [open, setOpen] = useState(true)
  const [portal, setPortal] = useState<HTMLDivElement | null>(null)
  const closing = useRef(false)
  const [opener] = useState(() => {
    const active = typeof document === 'undefined' ? null : document.activeElement
    return active instanceof HTMLElement && active !== document.body ? active : null
  })
  const body = <div className="modal-body" {...(bodyLabel && { role: 'region', 'aria-label': bodyLabel, tabIndex: 0 })}>{children}</div>
  const actions = footer !== null && <footer className="modal-footer">{footer ?? (
    <Dialog.Close type="button" className="button button-outline" disabled={pending}>Fechar</Dialog.Close>
  )}</footer>

  return <Dialog.Root open={open} onOpenChange={next => {
    if (!next && !pending) {
      closing.current = true
      setOpen(false)
    }
  }}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay" />
      <Dialog.Content
        ref={setPortal}
        className={`modal modal-${size} modal-${placement}`}
        aria-modal="true"
        inert={!open}
        {...(!description && { 'aria-describedby': undefined })}
        onCloseAutoFocus={event => {
          event.preventDefault()
          if (closing.current) {
            closing.current = false
            onClose()
          }
          if (document.activeElement !== document.body) return
          const target = opener?.isConnected && !opener.matches(':disabled') ? opener :
            document.querySelector<HTMLElement>('[data-modal-return]') ??
            document.querySelector<HTMLElement>('.page-heading button:not(:disabled)') ??
            document.querySelector<HTMLElement>('main[tabindex]')
          target?.focus()
        }}
        onEscapeKeyDown={event => {
          if (pending || (event.target instanceof Element && event.target.closest('[data-select-expanded], [data-date-picker-open]'))) {
            event.preventDefault()
          }
        }}
        onPointerDownOutside={event => {
          if (pending) event.preventDefault()
        }}
      >
        <header className="modal-header">
          {indicator && <div className="modal-indicator">{indicator}</div>}
          <div className="modal-heading">
            <Dialog.Title>{title}</Dialog.Title>
            {description && <Dialog.Description>{description}</Dialog.Description>}
            {badges && <div className="modal-badges">{badges}</div>}
          </div>
          <Dialog.Close type="button" className="icon-button modal-close" aria-label="Fechar janela" disabled={pending}>
            <X size={19} aria-hidden="true" />
          </Dialog.Close>
        </header>
        <ModalPortalContext.Provider value={portal}>
          {form
            ? <form {...form} className={`modal-form ${form.className ?? ''}`}>{body}{actions}</form>
            : <>{body}{actions}</>}
        </ModalPortalContext.Provider>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
