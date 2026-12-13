import { CalendarPlus, Eye, EyeOff, MoreHorizontal, Pencil, ReceiptText, UserMinus, UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import {
  contractTypes, formatCpfDisplay, maskCpfDisplay, maskedPayLabel, type ContractType, type EmployeeInput,
} from '../../domain/people'
import { Button, ErrorText, Field, IconButton, Modal, ModalClose } from '../../ui/components'
import { DatePicker } from '../../ui/DatePicker'
import { Select } from '../../ui/Select'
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
      size="lg"
      title={employee ? 'Editar cadastro funcional' : 'Nova admissão'}
      description="Dados de vínculo, jornada e remuneração do colaborador."
      pending={save.isPending} onClose={onClose}
      footer={<>
        <ModalClose asChild><Button variant="outline" disabled={save.isPending}>Cancelar</Button></ModalClose>
        <Button
            loading={save.isPending}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.(employee ? 'Cadastro funcional atualizado.' : 'Admissão iniciada com checklist de onboarding.')
                onClose()
              },
            })}
          >
            {employee ? 'Salvar alterações' : 'Iniciar admissão'}
          </Button>
      </>}
    >
      <div className="form-body">
        <div className="form-grid">
          <Field label="Nome completo" className="form-span"><input autoFocus maxLength={120} value={form.name} onChange={event => set({ name: event.target.value })} /></Field>
          <Field label="CPF"><input inputMode="numeric" placeholder="000.000.000-00" value={form.cpf} onChange={event => set({ cpf: event.target.value })} /></Field>
          <Select
            label="Vínculo"
            value={form.contractType}
            onValueChange={nextValue => set({ contractType: nextValue as ContractType })}
            options={Object.entries(contractTypes).map(([value, label]) => ({ value, label }))} />
          {form.contractType === 'pj' && (
            <Field label="CNPJ da PJ"><input inputMode="numeric" placeholder="00.000.000/0000-00" value={form.pjCnpj} onChange={event => set({ pjCnpj: event.target.value })} /></Field>
          )}
          <Field label="Cargo ou função"><input maxLength={80} value={form.role} onChange={event => set({ role: event.target.value })} /></Field>
          <Select label="Unidade / Setor" value={form.unitId} onValueChange={nextValue => set({ unitId: nextValue })} searchable
            options={data.units.map(unit => ({ value: unit.id, label: unit.name }))} />
          <Select label="Conta de acesso (opcional)" value={form.userId} onValueChange={nextValue => set({ userId: nextValue })}
            options={[{ value: '', label: 'Sem conta vinculada' }, ...data.users.map(user => ({ value: user.id, label: user.name }))]} />
          <DatePicker label={form.contractType === 'clt' ? 'Data de admissão' : 'Início da prestação'}
            value={form.admissionDate}
            onValueChange={nextDate => set({ admissionDate: nextDate })} />
          <Field label="Jornada semanal (horas)">
            <input type="number" min={1} max={44} value={form.weeklyHours} onChange={event => set({ weeklyHours: Number(event.target.value) })} />
          </Field>
          <Field label={form.contractType === 'clt' ? 'Salário mensal (R$)' : 'Valor mensal da prestação (R$)'}>
            <input inputMode="decimal" placeholder="0,00" value={form.pay} onChange={event => set({ pay: event.target.value })} />
          </Field>
        </div>
        <ErrorText error={save.error} />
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
      pending={save.isPending} onClose={onClose}
      footer={<>
        <ModalClose asChild><Button variant="outline" disabled={save.isPending}>Cancelar</Button></ModalClose>
        <Button
            loading={save.isPending}
            disabled={!selectedId || !startsOn}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.('Solicitação de férias registrada.')
                onClose()
              },
            })}
          >
            Solicitar férias
          </Button>
      </>}
    >
      <div className="form-body">
        {!employee && (
          <Select label="Colaborador CLT" value={selectedId} onValueChange={setSelectedId} searchable
            options={candidates.map(item => ({ value: item.id, label: `${item.name} · ${item.vacation?.available ?? 0} dia(s) disponíveis ` }))} />
        )}
        <div className="form-grid">
          <DatePicker label="Início" value={startsOn} onValueChange={setStartsOn} />
          <Field label="Quantidade de dias"><input type="number" min={5} max={30} value={days} onChange={event => setDays(event.target.value)} /></Field>
        </div>
        <p className="muted hr-modal-note">
          Regra CLT: até 3 períodos por ciclo aquisitivo, sendo um com pelo menos 14 dias e os demais com no mínimo 5 dias.
        </p>
        <ErrorText error={save.error} />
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
      pending={save.isPending} onClose={onClose}
      footer={<>
        <ModalClose asChild><Button variant="outline" disabled={save.isPending}>Cancelar</Button></ModalClose>
        <Button
            variant="danger"
            loading={save.isPending}
            disabled={!selectedId || reason.trim().length < 3}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.('Desligamento registrado na auditoria.')
                onClose()
              },
            })}
          >
            Confirmar desligamento
          </Button>
      </>}
    >
      <div className="form-body">
        {!employee && (
          <Select label="Colaborador ativo" value={selectedId} onValueChange={setSelectedId} searchable
            options={candidates.map(item => ({ value: item.id, label: `${item.name} · ${contractTypes[item.contractType]} · ${item.unitName}` }))} />
        )}
        <div className="form-grid">
          <DatePicker label="Data do desligamento" value={date} onValueChange={setDate} />
          <Field label="Motivo"><input maxLength={200} placeholder="Ex.: Pedido de demissão, fim de contrato…" value={reason} onChange={event => setReason(event.target.value)} /></Field>
        </div>
        {target?.userId && (
          <p className="error-text" role="status">
            Ao confirmar, a conta de acesso vinculada no Hammer One será desativada imediatamente e todas as sessões abertas serão encerradas.
          </p>
        )}
        <ErrorText error={save.error} />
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
      pending={save.isPending} onClose={onClose}
      footer={<>
        <ModalClose asChild><Button variant="outline" disabled={save.isPending}>Cancelar</Button></ModalClose>
        <Button
            loading={save.isPending}
            disabled={!selectedId || !documentRef.trim() || !amount.trim()}
            onClick={() => save.mutate(undefined, {
              onSuccess: () => {
                onSaved?.('NF PJ lançada e enviada como conta a pagar no Financeiro.')
                onClose()
              },
            })}
          >
            Lançar NF do mês
          </Button>
      </>}
    >
      <div className="form-body">
        {!employee && (
          <Select label="Prestador PJ" value={selectedId} onValueChange={nextValue => {
                const nextId = nextValue
                setSelectedId(nextId)
                const next = candidates.find(item => item.id === nextId)
                if (next?.pay) setAmount(next.pay)
              }} searchable
            options={candidates.map(item => ({ value: item.id, label: `${item.name} · ${item.unitName}` }))} />
        )}
        <div className="form-grid">
          <DatePicker label="Competência (AAAA-MM)" granularity="month" value={competence} onValueChange={setCompetence} />
          <Field label="Número da NF">
            <input maxLength={60} placeholder="Ex.: NF-2026-0142" value={documentRef} onChange={event => setDocumentRef(event.target.value)} />
          </Field>
          <Field label="Valor (R$)">
            <input inputMode="decimal" placeholder={target?.pay ?? '0,00'} value={amount} onChange={event => setAmount(event.target.value)} />
          </Field>
          <DatePicker label="Vencimento" value={dueDate} onValueChange={setDueDate} />
        </div>
        <ErrorText error={save.error} />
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
