import { CalendarPlus, Eye, EyeOff, MoreHorizontal, Pencil, ReceiptText, UserMinus, UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import {
  contractTypes, formatCpfDisplay, maskCpfDisplay, maskedPayLabel, type ContractType, type EmployeeInput,
} from '../../domain/people'
import { Button, ErrorText, Field, IconButton, Modal } from '../../ui/components'
import { currency, peopleKey, workspaceToday, type Employee, type Overview } from './peopleModel'

export function SensitiveText({
  value,
  maskedValue,
  revealed,
  canReveal,
  onToggle,
  revealLabel,
  hideLabel,
}: {
  value: string
  maskedValue: string
  revealed: boolean
  canReveal: boolean
  onToggle: () => void
  revealLabel: string
  hideLabel: string
}) {
  const shown = canReveal && revealed
  return (
    <span className="hr-sensitive">
      <span className="hr-sensitive-value">{shown ? value : maskedValue}</span>
      {canReveal && (
        <button
          type="button"
          className="hr-eye-btn"
          aria-pressed={shown}
          aria-label={shown ? hideLabel : revealLabel}
          title={shown ? hideLabel : revealLabel}
          onClick={event => {
            event.stopPropagation()
            onToggle()
          }}
        >
          {shown ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
        </button>
      )}
    </span>
  )
}

export function CpfValue({
  employee,
  seesPay,
  revealed,
  onToggle,
}: {
  employee: Employee
  seesPay: boolean
  revealed: boolean
  onToggle: () => void
}) {
  return (
    <SensitiveText
      value={formatCpfDisplay(employee.cpf)}
      maskedValue={maskCpfDisplay(employee.cpf)}
      revealed={revealed}
      canReveal={seesPay}
      onToggle={onToggle}
      revealLabel={`Revelar CPF de ${employee.name}`}
      hideLabel={`Ocultar CPF de ${employee.name}`}
    />
  )
}

export function PayValue({
  employee,
  seesPay,
  revealed,
  onToggle,
}: {
  employee: Employee
  seesPay: boolean
  revealed: boolean
  onToggle: () => void
}) {
  const formatted = employee.pay !== undefined ? currency.format(Number(employee.pay)) : maskedPayLabel
  return (
    <SensitiveText
      value={formatted}
      maskedValue={maskedPayLabel}
      revealed={revealed}
      canReveal={seesPay && employee.pay !== undefined}
      onToggle={onToggle}
      revealLabel={`Revelar remuneração de ${employee.name}`}
      hideLabel={`Ocultar remuneração de ${employee.name}`}
    />
  )
}

export function EmployeeEditor({
  data,
  employee,
  onClose,
  onSaved,
}: {
  data: Overview
  employee?: Employee
  onClose: () => void
  onSaved?: (message: string) => void
}) {
  const today = workspaceToday(data)
  const [form, setForm] = useState<Omit<EmployeeInput, 'weeklyHours'> & { weeklyHours: number }>({
    name: employee?.name ?? '',
    cpf: employee?.cpf ?? '',
    contractType: employee?.contractType ?? 'clt',
    role: employee?.role ?? '',
    unitId: employee?.unitId ?? data.units[0]?.id ?? '',
    userId: employee?.userId ?? '',
    admissionDate: employee?.admissionDate ?? today,
    weeklyHours: employee?.weeklyHours ?? 40,
    pay: employee?.pay ?? '',
    pjCnpj: employee?.pjCnpj ?? '',
  })
  const set = (patch: Partial<typeof form>) => setForm(current => ({ ...current, ...patch }))
  const save = useWorkspaceMutation(
    () => apiClient.write(employee ? `people/${encodeURIComponent(employee.id)}` : 'people', employee ? 'PUT' : 'POST', form),
    [peopleKey],
  )
  return (
    <Modal
      wide
      title={employee ? 'Editar cadastro funcional' : 'Nova admissão'}
      description="Dados de vínculo, jornada e remuneração do colaborador."
      onClose={() => { if (!save.isPending) onClose() }}
    >
      <div className="form-body">
        <div className="form-grid">
          <Field label="Nome completo"><input autoFocus maxLength={120} value={form.name} onChange={event => set({ name: event.target.value })} /></Field>
          <Field label="CPF"><input inputMode="numeric" placeholder="000.000.000-00" value={form.cpf} onChange={event => set({ cpf: event.target.value })} /></Field>
          <Field label="Vínculo"><select value={form.contractType} onChange={event => set({ contractType: event.target.value as ContractType })}>
            {Object.entries(contractTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          {form.contractType === 'pj' && (
            <Field label="CNPJ da PJ"><input inputMode="numeric" placeholder="00.000.000/0000-00" value={form.pjCnpj} onChange={event => set({ pjCnpj: event.target.value })} /></Field>
          )}
          <Field label="Cargo ou função"><input maxLength={80} value={form.role} onChange={event => set({ role: event.target.value })} /></Field>
          <Field label="Unidade / Setor"><select value={form.unitId} onChange={event => set({ unitId: event.target.value })}>
            {data.units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
          </select></Field>
          <Field label="Conta de acesso (opcional)"><select value={form.userId} onChange={event => set({ userId: event.target.value })}>
            <option value="">Sem conta vinculada</option>
            {data.users.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select></Field>
          <Field label={form.contractType === 'clt' ? 'Data de admissão' : 'Início da prestação'}>
            <input type="date" value={form.admissionDate} onChange={event => set({ admissionDate: event.target.value })} />
          </Field>
          <Field label="Jornada semanal (horas)">
            <input type="number" min={1} max={44} value={form.weeklyHours} onChange={event => set({ weeklyHours: Number(event.target.value) })} />
          </Field>
          <Field label={form.contractType === 'clt' ? 'Salário mensal (R$)' : 'Valor mensal da prestação (R$)'}>
            <input inputMode="decimal" placeholder="0,00" value={form.pay} onChange={event => set({ pay: event.target.value })} />
          </Field>
        </div>
        <ErrorText error={save.error} />
        <div className="form-footer">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button
            disabled={save.isPending}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.(employee ? 'Cadastro funcional atualizado.' : 'Admissão iniciada com checklist de onboarding.')
                onClose()
              },
            })}
          >
            {employee ? 'Salvar alterações' : 'Iniciar admissão'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function VacationModal({
  data,
  employee,
  onClose,
  onSaved,
}: {
  data: Overview
  employee?: Employee
  onClose: () => void
  onSaved?: (message: string) => void
}) {
  const candidates = data.employees.filter(item => !item.terminationDate && item.contractType === 'clt' && item.canEdit)
  const [selectedId, setSelectedId] = useState(employee?.id ?? candidates[0]?.id ?? '')
  const target = employee ?? candidates.find(item => item.id === selectedId)
  const [startsOn, setStartsOn] = useState(workspaceToday(data))
  const [days, setDays] = useState('15')
  const save = useWorkspaceMutation(
    () => apiClient.write(`people/${encodeURIComponent(selectedId)}/vacations`, 'POST', { startsOn, days }),
    [peopleKey],
  )

  return (
    <Modal
      title="Lançar férias"
      description={target ? `${target.name} · saldo atual de ${target.vacation?.available ?? 0} dia(s)` : 'Solicitação de período de férias CLT.'}
      onClose={() => { if (!save.isPending) onClose() }}
    >
      <div className="form-body">
        {!employee && (
          <Field label="Colaborador CLT">
            <select value={selectedId} onChange={event => setSelectedId(event.target.value)}>
              {candidates.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.vacation?.available ?? 0} dia(s) disponíveis
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="form-grid">
          <Field label="Início"><input type="date" value={startsOn} onChange={event => setStartsOn(event.target.value)} /></Field>
          <Field label="Quantidade de dias"><input type="number" min={5} max={30} value={days} onChange={event => setDays(event.target.value)} /></Field>
        </div>
        <p className="muted hr-modal-note">
          Regra CLT: até 3 períodos por ciclo aquisitivo, sendo um com pelo menos 14 dias e os demais com no mínimo 5 dias.
        </p>
        <ErrorText error={save.error} />
        <div className="form-footer">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button
            disabled={save.isPending || !selectedId || !startsOn}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.('Solicitação de férias registrada.')
                onClose()
              },
            })}
          >
            Solicitar férias
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function TerminationModal({
  data,
  employee,
  onClose,
  onSaved,
}: {
  data: Overview
  employee?: Employee
  onClose: () => void
  onSaved?: (message: string) => void
}) {
  const candidates = data.employees.filter(item => !item.terminationDate && item.canEdit)
  const [selectedId, setSelectedId] = useState(employee?.id ?? candidates[0]?.id ?? '')
  const target = employee ?? candidates.find(item => item.id === selectedId)
  const [date, setDate] = useState(workspaceToday(data))
  const [reason, setReason] = useState('')
  const save = useWorkspaceMutation(
    () => apiClient.write(`people/${encodeURIComponent(selectedId)}/termination`, 'PATCH', { date, reason }),
    [peopleKey],
  )

  return (
    <Modal
      title="Registrar desligamento"
      description={target ? `${target.name} · ${target.role}` : 'Encerramento de vínculo funcional.'}
      onClose={() => { if (!save.isPending) onClose() }}
    >
      <div className="form-body">
        {!employee && (
          <Field label="Colaborador ativo">
            <select value={selectedId} onChange={event => setSelectedId(event.target.value)}>
              {candidates.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name} · {contractTypes[item.contractType]} · {item.unitName}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="form-grid">
          <Field label="Data do desligamento"><input type="date" value={date} onChange={event => setDate(event.target.value)} /></Field>
          <Field label="Motivo"><input maxLength={200} placeholder="Ex.: Pedido de demissão, fim de contrato…" value={reason} onChange={event => setReason(event.target.value)} /></Field>
        </div>
        {target?.userId && (
          <p className="error-text" role="status">
            Ao confirmar, a conta de acesso vinculada no Hammer One será desativada imediatamente e todas as sessões abertas serão encerradas.
          </p>
        )}
        <ErrorText error={save.error} />
        <div className="form-footer">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button
            variant="danger"
            disabled={save.isPending || !selectedId || reason.trim().length < 3}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.('Desligamento registrado na auditoria.')
                onClose()
              },
            })}
          >
            Confirmar desligamento
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function PjInvoiceModal({
  data,
  employee,
  defaultCompetence,
  onClose,
  onSaved,
}: {
  data: Overview
  employee?: Employee
  defaultCompetence?: string
  onClose: () => void
  onSaved?: (message: string) => void
}) {
  const today = workspaceToday(data)
  const candidates = data.employees.filter(item => !item.terminationDate && item.contractType === 'pj' && item.canEdit)
  const initialEmployee = employee ?? candidates[0]
  const [selectedId, setSelectedId] = useState(initialEmployee?.id ?? '')
  const target = employee ?? candidates.find(item => item.id === selectedId)
  const [competence, setCompetence] = useState(defaultCompetence ?? today.slice(0, 7))
  const [amount, setAmount] = useState(initialEmployee?.pay ?? '')
  const [documentRef, setDocumentRef] = useState('')
  const [dueDate, setDueDate] = useState(today)

  const save = useWorkspaceMutation(
    () => apiClient.write(`people/${encodeURIComponent(selectedId)}/pj-invoices`, 'POST', { competence, amount, documentRef, dueDate }),
    [peopleKey, ['finance']],
  )

  return (
    <Modal
      title="Lançar NF de prestador PJ"
      description="Gera automaticamente uma conta a pagar na categoria de pessoal sujeita às aprovações do Financeiro."
      onClose={() => { if (!save.isPending) onClose() }}
    >
      <div className="form-body">
        {!employee && (
          <Field label="Prestador PJ">
            <select
              value={selectedId}
              onChange={event => {
                const nextId = event.target.value
                setSelectedId(nextId)
                const next = candidates.find(item => item.id === nextId)
                if (next?.pay) setAmount(next.pay)
              }}
            >
              {candidates.map(item => (
                <option key={item.id} value={item.id}>{item.name} · {item.unitName}</option>
              ))}
            </select>
          </Field>
        )}
        <div className="form-grid">
          <Field label="Competência (AAAA-MM)">
            <input type="month" value={competence} onChange={event => setCompetence(event.target.value)} />
          </Field>
          <Field label="Número da NF">
            <input maxLength={60} placeholder="Ex.: NF-2026-0142" value={documentRef} onChange={event => setDocumentRef(event.target.value)} />
          </Field>
          <Field label="Valor (R$)">
            <input inputMode="decimal" placeholder={target?.pay ?? '0,00'} value={amount} onChange={event => setAmount(event.target.value)} />
          </Field>
          <Field label="Vencimento">
            <input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} />
          </Field>
        </div>
        <ErrorText error={save.error} />
        <div className="form-footer">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button
            disabled={save.isPending || !selectedId || !documentRef.trim() || !amount.trim()}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.('NF PJ lançada e enviada como conta a pagar no Financeiro.')
                onClose()
              },
            })}
          >
            Lançar NF do mês
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function EmployeeActionMenu({
  employee,
  seesPay,
  onOpenProfile,
  onEdit,
  onVacation,
  onInvoice,
  onTerminate,
}: {
  employee: Employee
  seesPay: boolean
  onOpenProfile: () => void
  onEdit: () => void
  onVacation: () => void
  onInvoice: () => void
  onTerminate: () => void
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  function run(action: () => void) {
    setOpen(false)
    action()
  }

  return (
    <div className="hr-action-menu" ref={containerRef}>
      <IconButton
        label={`Ações para ${employee.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={event => {
          event.stopPropagation()
          setOpen(current => !current)
        }}
      >
        <MoreHorizontal size={17} />
      </IconButton>
      {open && (
        <div id={menuId} role="menu" className="hr-dropdown" aria-label={`Ações de ${employee.name}`}>
          <button type="button" role="menuitem" onClick={() => run(onOpenProfile)}>
            <UserRound size={15} aria-hidden="true" /> Ver perfil completo
          </button>
          {employee.canEdit && seesPay && (
            <button type="button" role="menuitem" onClick={() => run(onEdit)}>
              <Pencil size={15} aria-hidden="true" /> Editar cadastro
            </button>
          )}
          {employee.canEdit && employee.contractType === 'clt' && (
            <button type="button" role="menuitem" onClick={() => run(onVacation)}>
              <CalendarPlus size={15} aria-hidden="true" /> Lançar férias
            </button>
          )}
          {employee.canEdit && employee.contractType === 'pj' && seesPay && (
            <button type="button" role="menuitem" onClick={() => run(onInvoice)}>
              <ReceiptText size={15} aria-hidden="true" /> Lançar NF do mês
            </button>
          )}
          {employee.canEdit && (
            <>
              <div className="hr-dropdown-divider" role="separator" />
              <button type="button" role="menuitem" className="hr-dropdown-danger" onClick={() => run(onTerminate)}>
                <UserMinus size={15} aria-hidden="true" /> Registrar desligamento
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
