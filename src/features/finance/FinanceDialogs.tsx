import * as Dialog from '@radix-ui/react-dialog'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowDownLeft, ArrowUpRight, Check, ChevronDown, Eye, ListChecks, MoreHorizontal, Pencil, Trash2, X,
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import {
  approvalStatuses, bankAccountInputSchema, categoryInputSchema, financeTitleInputSchema, secondApprovalCents,
  titleKinds, titleStatuses, type FinanceOverview, type FinanceTitleInput, type TitleKind,
} from '../../domain/finance-titles'
import { Badge, Button, ErrorText, Field, FormFooter, IconButton, Modal } from '../../ui/components'
import { dateLabel } from '../records/Records'
import {
  brl, daysOverdue, financeOverviewKey, installmentState, titleInstallmentSummary,
  type FinanceInstallment, type FinanceTitle,
} from './financeModel'

export function TitleEditorModal({
  data,
  title,
  defaultKind,
  today,
  onClose,
  onSaved,
}: {
  data: FinanceOverview
  title?: FinanceTitle
  defaultKind?: TitleKind
  today: string
  onClose: () => void
  onSaved?: (message: string) => void
}) {
  const isEditing = Boolean(title)
  const sortedInstallments = title ? [...title.installments].sort((a, b) => a.number - b.number) : []
  const firstDueDate = sortedInstallments[0]?.dueDate ?? today
  const fromPurchase = Boolean(title?.purchaseId)

  const { register, handleSubmit, watch, formState: { errors } } = useForm<z.input<typeof financeTitleInputSchema>, unknown, FinanceTitleInput>({
    resolver: zodResolver(financeTitleInputSchema),
    defaultValues: title
      ? {
          kind: title.kind,
          counterparty: title.counterparty,
          categoryId: title.categoryId,
          unitId: title.unitId,
          documentRef: title.documentRef,
          description: title.description,
          total: title.total.replace('.', ','),
          issueDate: title.issueDate,
          firstDueDate,
          installments: Math.max(1, title.installments.length),
        }
      : {
          kind: defaultKind ?? 'payable',
          counterparty: '',
          categoryId: '',
          unitId: data.units[0]?.id ?? '',
          documentRef: '',
          description: '',
          total: '',
          issueDate: today,
          firstDueDate: today,
          installments: 1,
        },
  })

  const selectedKind = watch('kind')
  const save = useWorkspaceMutation(
    (input: FinanceTitleInput) =>
      title
        ? apiClient.write(`finance/titles/${encodeURIComponent(title.id)}`, 'PUT', input)
        : apiClient.write('finance/titles', 'POST', input),
    [financeOverviewKey],
  )

  return (
    <Modal
      wide
      title={isEditing ? 'Editar título' : 'Novo título'}
      description={
        isEditing
          ? 'Alterações de valor, tipo ou parcelamento em títulos já aprovados reiniciam o ciclo de alçadas.'
          : `Contas a pagar acima de ${brl(secondApprovalCents / 100)} exigem duas aprovações.`
      }
      onClose={() => { if (!save.isPending) onClose() }}
    >
      <form
        className="form-body"
        noValidate
        onSubmit={handleSubmit(input =>
          save.mutate(input, {
            onSuccess: () => {
              onSaved?.(isEditing ? 'Título atualizado.' : 'Título cadastrado.')
              onClose()
            },
          }),
        )}
      >
        <div className="form-grid">
          <Field label="Tipo">
            <select disabled={fromPurchase} {...register('kind')}>
              {Object.entries(titleKinds).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="Contraparte" error={errors.counterparty?.message}>
            <input autoFocus maxLength={120} placeholder="Fornecedor, cliente ou prestador" {...register('counterparty')} />
          </Field>
          <Field label="Categoria" error={errors.categoryId?.message}>
            <select {...register('categoryId')}>
              <option value="">Selecione</option>
              {data.categories
                .filter(item => item.active && (item.kind === 'income') === (selectedKind === 'receivable'))
                .map(item => (
                  <option key={item.id} value={item.id}>{item.code} · {item.name}</option>
                ))}
            </select>
          </Field>
          <Field label="Centro de custo ou unidade" error={errors.unitId?.message}>
            <select {...register('unitId')}>
              {data.units.map(unit => (
                <option key={unit.id} value={unit.id}>{unit.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Valor total (R$)" error={errors.total?.message}>
            <input inputMode="decimal" readOnly={fromPurchase} placeholder="0,00" {...register('total')} />
          </Field>
          <Field label="Documento (NF, boleto)" error={errors.documentRef?.message}>
            <input maxLength={60} {...register('documentRef')} />
          </Field>
          <Field label="Emissão" error={errors.issueDate?.message}>
            <input type="date" {...register('issueDate')} />
          </Field>
          <Field label="Primeiro vencimento" error={errors.firstDueDate?.message}>
            <input type="date" {...register('firstDueDate')} />
          </Field>
          <Field label="Parcelas mensais" error={errors.installments?.message}>
            <input type="number" min={1} max={60} {...register('installments')} />
          </Field>
        </div>
        {fromPurchase && (
          <p className="fin-modal-note">
            Título originado de pedido de compra: tipo e valor total permanecem bloqueados para preservar o vínculo com a cotação.
          </p>
        )}
        <Field label="Descrição" error={errors.description?.message}>
          <textarea rows={2} maxLength={600} {...register('description')} />
        </Field>
        <ErrorText error={save.error} />
        <FormFooter onClose={onClose} pending={save.isPending} submit={isEditing ? 'Salvar alterações' : 'Cadastrar título'} />
      </form>
    </Modal>
  )
}

export function SettleInstallmentDialog({
  data,
  title,
  installment,
  statement,
  today,
  onClose,
  onSettled,
}: {
  data: FinanceOverview
  title?: FinanceTitle
  installment: FinanceInstallment
  statement?: { id: string; date: string }
  today: string
  onClose: () => void
  onSettled?: (message: string) => void
}) {
  const accounts = data.bankAccounts.filter(item => item.active)
  const openInstallments = title
    ? [...title.installments].filter(item => !item.paidOn).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number)
    : [installment]

  const [selectedInstallmentId, setSelectedInstallmentId] = useState(installment.id)
  const activeInstallment = openInstallments.find(item => item.id === selectedInstallmentId) ?? installment
  const [bankAccountId, setBankAccountId] = useState(accounts[0]?.id ?? '')
  const [paidOn, setPaidOn] = useState(statement?.date ?? today)

  const settle = useWorkspaceMutation(
    () =>
      apiClient.write(`finance/installments/${encodeURIComponent(activeInstallment.id)}/settle`, 'PATCH', {
        bankAccountId,
        paidOn,
        ...(statement ? { statementRef: statement.id } : {}),
      }),
    [financeOverviewKey],
  )

  return (
    <Modal
      title="Baixar parcela"
      description={`${title ? `${title.counterparty} · ` : ''}Parcela ${activeInstallment.number} · ${brl(activeInstallment.amount)} · vence ${dateLabel(activeInstallment.dueDate)}`}
      onClose={() => { if (!settle.isPending) onClose() }}
    >
      <div className="form-body">
        {!statement && openInstallments.length > 1 && (
          <Field label="Parcela em aberto">
            <select value={activeInstallment.id} onChange={event => setSelectedInstallmentId(event.target.value)}>
              {openInstallments.map(item => (
                <option key={item.id} value={item.id}>
                  {item.number}ª parcela · vence {dateLabel(item.dueDate)} · {brl(item.amount)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {accounts.length ? (
          <div className="form-grid">
            <Field label="Conta bancária">
              <select value={bankAccountId} onChange={event => setBankAccountId(event.target.value)}>
                {accounts.map(item => (
                  <option key={item.id} value={item.id}>{item.name} · {item.bank}</option>
                ))}
              </select>
            </Field>
            <Field label="Data do pagamento">
              <input type="date" value={paidOn} onChange={event => setPaidOn(event.target.value)} />
            </Field>
          </div>
        ) : (
          <p className="muted">Cadastre uma conta bancária em Conciliação bancária antes de baixar parcelas.</p>
        )}
        <ErrorText error={settle.error} />
        <div className="form-footer">
          <Button variant="outline" onClick={onClose} disabled={settle.isPending}>Cancelar</Button>
          <Button
            disabled={!bankAccountId || settle.isPending}
            onClick={() =>
              settle.mutate(undefined, {
                onSuccess: () => {
                  onSettled?.(`Parcela ${activeInstallment.number} baixada com sucesso.`)
                  onClose()
                },
              })
            }
          >
            {settle.isPending ? 'Confirmando…' : 'Confirmar baixa'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function TitleActionMenu({
  title,
  expanded,
  onToggleExpand,
  onDetails,
  onEdit,
  onCancel,
}: {
  title: FinanceTitle
  expanded?: boolean
  onToggleExpand?: () => void
  onDetails: () => void
  onEdit: () => void
  onCancel: () => void
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false)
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

  const canCancel = title.status === 'open' && title.canUpdate
  const canEdit = title.status === 'open' && title.canUpdate

  return (
    <div className="fin-action-menu" ref={containerRef}>
      <IconButton
        label={`Mais ações para ${title.counterparty}`}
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
        <div id={menuId} role="menu" className="fin-dropdown" aria-label={`Ações de ${title.counterparty}`}>
          <button type="button" role="menuitem" onClick={() => run(onDetails)}>
            <Eye size={15} aria-hidden="true" /> Ver detalhes
          </button>
          {onToggleExpand && (
            <button type="button" role="menuitem" onClick={() => run(onToggleExpand)}>
              <ListChecks size={15} aria-hidden="true" /> {expanded ? 'Recolher parcelas' : 'Expandir parcelas'}
            </button>
          )}
          {canEdit && (
            <button type="button" role="menuitem" onClick={() => run(onEdit)}>
              <Pencil size={15} aria-hidden="true" /> Editar título
            </button>
          )}
          {canCancel && (
            <>
              <div className="fin-dropdown-divider" role="separator" />
              <button type="button" role="menuitem" className="fin-dropdown-danger" onClick={() => run(onCancel)}>
                <Trash2 size={15} aria-hidden="true" /> Cancelar título
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function TitleDetailDrawer({
  data,
  title,
  today,
  onClose,
  onEdit,
  onSettle,
  onApprove,
  onReject,
  onCancel,
  deciding,
}: {
  data: FinanceOverview
  title: FinanceTitle
  today: string
  onClose: () => void
  onEdit: (title: FinanceTitle) => void
  onSettle: (title: FinanceTitle, installment: FinanceInstallment) => void
  onApprove: (title: FinanceTitle) => void
  onReject: (title: FinanceTitle) => void
  onCancel: (title: FinanceTitle) => void
  deciding?: boolean
}) {
  const summary = titleInstallmentSummary(title, today)
  const bankMap = new Map(data.bankAccounts.map(account => [account.id, account]))
  const isReceivable = title.kind === 'receivable'

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="fin-drawer" aria-label={`Detalhes de ${title.counterparty}`}>
          <div className="fin-drawer-head">
            <div className="fin-drawer-identity">
              <span className={`fin-dir-icon ${isReceivable ? 'fin-dir-in' : 'fin-dir-out'}`} aria-hidden="true">
                {isReceivable ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
              </span>
              <div>
                <Dialog.Title>{title.counterparty}</Dialog.Title>
                <Dialog.Description>
                  {titleKinds[title.kind]} · {title.categoryName} · {title.unitName}
                </Dialog.Description>
                <div className="fin-drawer-badges">
                  <Badge tone={isReceivable ? 'green' : 'amber'}>
                    {isReceivable ? 'Entrada (Receber)' : 'Saída (Pagar)'}
                  </Badge>
                  <Badge
                    tone={
                      title.approval === 'approved'
                        ? 'green'
                        : title.approval === 'notRequired'
                          ? 'blue'
                          : title.approval === 'rejected'
                            ? 'danger'
                            : 'amber'
                    }
                  >
                    {approvalStatuses[title.approval]}
                  </Badge>
                  {summary.hasOverdue && <Badge tone="danger">{summary.overdueInstallments.length} vencida(s)</Badge>}
                </div>
              </div>
            </div>
            <Dialog.Close asChild>
              <IconButton label="Fechar detalhes"><X size={19} /></IconButton>
            </Dialog.Close>
          </div>

          <div className="fin-drawer-body">
            <section className="fin-drawer-section" aria-label="Resumo financeiro">
              <h3>Resumo do título</h3>
              <dl className="fin-kv-grid">
                <div>
                  <dt>Valor total</dt>
                  <dd>{brl(title.total)}</dd>
                </div>
                <div>
                  <dt>Saldo em aberto</dt>
                  <dd>{brl(summary.openAmount)} · {titleStatuses[title.status]}</dd>
                </div>
                <div>
                  <dt>Centro de custo</dt>
                  <dd>{title.unitName}</dd>
                </div>
                <div>
                  <dt>Categoria</dt>
                  <dd>{title.categoryName}</dd>
                </div>
                <div>
                  <dt>Documento</dt>
                  <dd>{title.documentRef || 'Não informado'}</dd>
                </div>
                <div>
                  <dt>Emissão / Cadastro</dt>
                  <dd>{dateLabel(title.issueDate)} · {title.createdByName}</dd>
                </div>
              </dl>
              {title.description && <div className="fin-description-box">{title.description}</div>}
            </section>

            <section className="fin-drawer-section" aria-label="Aprovação e segregação">
              <h3>Aprovação ({title.approvals.length}/{title.requiredApprovals})</h3>
              {title.approvals.length > 0 ? (
                <ul className="fin-installment-list">
                  {title.approvals.map(item => (
                    <li key={item.approverId} className="fin-installment-item">
                      <span><strong>{item.approverName}</strong></span>
                      <Badge tone={item.decision === 'approved' ? 'green' : 'danger'}>
                        {item.decision === 'approved' ? 'Aprovado' : 'Reprovado'}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  {title.requiredApprovals === 0
                    ? 'Contas a receber não exigem aprovação prévia.'
                    : 'Nenhuma decisão registrada ainda.'}
                </p>
              )}
              {title.approval === 'pending' && !title.canApprove && title.status !== 'cancelled' && (
                <p className="fin-segregation-note">
                  Segregação de funções: quem cadastrou o título não aprova e alçadas acima de {brl(secondApprovalCents / 100)} exigem dois aprovadores distintos.
                </p>
              )}
              {title.canApprove && title.status !== 'cancelled' && (
                <div className="row-actions">
                  <Button
                    variant="outline"
                    className="fin-btn-xs fin-btn-approve"
                    disabled={deciding}
                    onClick={() => onApprove(title)}
                  >
                    <Check size={14} /> Aprovar título
                  </Button>
                  <Button variant="ghost" className="fin-btn-xs" disabled={deciding} onClick={() => onReject(title)}>
                    <X size={14} /> Reprovar
                  </Button>
                </div>
              )}
            </section>

            <section className="fin-drawer-section" aria-label="Parcelas do título">
              <h3>Parcelas ({title.installments.length})</h3>
              <ul className="fin-installment-list">
                {summary.sorted.map(item => {
                  const state = installmentState(item, title.status, today)
                  const bank = item.bankAccountId ? bankMap.get(item.bankAccountId) : undefined
                  return (
                    <li key={item.id} className="fin-installment-item">
                      <div className="fin-installment-item-info">
                        <strong>{item.number}ª</strong>
                        <span>{dateLabel(item.dueDate)}</span>
                        {state === 'paid' && <Badge tone="green">Paga em {dateLabel(item.paidOn!)}</Badge>}
                        {state === 'overdue' && <Badge tone="danger">Vencida há {daysOverdue(item.dueDate, today)}d</Badge>}
                        {state === 'due_today' && <Badge tone="amber">Vence hoje</Badge>}
                        {state === 'upcoming' && <Badge tone="neutral">A vencer</Badge>}
                        {state === 'cancelled' && <Badge tone="neutral">Cancelada</Badge>}
                        {bank && <small className="muted">{bank.name}</small>}
                      </div>
                      <div className="fin-installment-item-actions">
                        <strong>{brl(item.amount)}</strong>
                        {!item.paidOn && summary.canSettleNow && (
                          <Button variant="outline" className="fin-btn-xs" onClick={() => onSettle(title, item)}>
                            Baixar
                          </Button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          </div>

          <div className="fin-drawer-footer">
            <div className="row-actions">
              {title.status === 'open' && title.canUpdate && (
                <>
                  <Button variant="outline" className="fin-btn-xs" onClick={() => onEdit(title)}>
                    <Pencil size={14} /> Editar
                  </Button>
                  <Button variant="danger" className="fin-btn-xs" onClick={() => onCancel(title)}>
                    <Trash2 size={14} /> Cancelar título
                  </Button>
                </>
              )}
            </div>
            <Button variant="outline" onClick={onClose}>Fechar</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function CategoryEditorModal({
  onClose,
  onSaved,
}: {
  onClose: () => void
  onSaved?: (message: string) => void
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof categoryInputSchema>>({
    resolver: zodResolver(categoryInputSchema),
    defaultValues: { code: '', name: '', kind: 'expense' },
  })
  const save = useWorkspaceMutation(
    (input: z.infer<typeof categoryInputSchema>) => apiClient.write('finance/categories', 'POST', input),
    [financeOverviewKey],
  )

  return (
    <Modal title="Nova categoria financeira" description="Classificação usada nos lançamentos e relatórios de centro de custo." onClose={() => { if (!save.isPending) onClose() }}>
      <form
        className="form-body"
        noValidate
        onSubmit={handleSubmit(input =>
          save.mutate(input, {
            onSuccess: () => {
              onSaved?.(`Categoria ${input.code} · ${input.name} cadastrada.`)
              onClose()
            },
          }),
        )}
      >
        <div className="form-grid">
          <Field label="Código" error={errors.code?.message}>
            <input autoFocus maxLength={20} placeholder="Ex.: 2.04" {...register('code')} />
          </Field>
          <Field label="Natureza" error={errors.kind?.message}>
            <select {...register('kind')}>
              <option value="expense">Despesa (Saída)</option>
              <option value="income">Receita (Entrada)</option>
            </select>
          </Field>
        </div>
        <Field label="Nome da categoria" error={errors.name?.message}>
          <input maxLength={80} placeholder="Ex.: Softwares e licenças" {...register('name')} />
        </Field>
        <ErrorText error={save.error} />
        <FormFooter onClose={onClose} pending={save.isPending} submit="Cadastrar categoria" />
      </form>
    </Modal>
  )
}

export function BankAccountEditorModal({
  onClose,
  onSaved,
}: {
  onClose: () => void
  onSaved?: (message: string) => void
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof bankAccountInputSchema>>({
    resolver: zodResolver(bankAccountInputSchema),
    defaultValues: { name: '', bank: '' },
  })
  const save = useWorkspaceMutation(
    (input: z.infer<typeof bankAccountInputSchema>) => apiClient.write('finance/bank-accounts', 'POST', input),
    [financeOverviewKey],
  )

  return (
    <Modal title="Nova conta bancária" description="Conta utilizada na baixa de parcelas e na conciliação de extratos OFX." onClose={() => { if (!save.isPending) onClose() }}>
      <form
        className="form-body"
        noValidate
        onSubmit={handleSubmit(input =>
          save.mutate(input, {
            onSuccess: () => {
              onSaved?.(`Conta ${input.name} cadastrada.`)
              onClose()
            },
          }),
        )}
      >
        <div className="form-grid">
          <Field label="Apelido da conta" error={errors.name?.message}>
            <input autoFocus maxLength={80} placeholder="Ex.: Conta Movimento" {...register('name')} />
          </Field>
          <Field label="Banco" error={errors.bank?.message}>
            <input maxLength={80} placeholder="Ex.: Itaú, Banco do Brasil…" {...register('bank')} />
          </Field>
        </div>
        <ErrorText error={save.error} />
        <FormFooter onClose={onClose} pending={save.isPending} submit="Cadastrar conta" />
      </form>
    </Modal>
  )
}

export function ExpandChevron({ expanded }: { expanded: boolean }) {
  return <ChevronDown size={14} aria-hidden="true" style={expanded ? { transform: 'rotate(180deg)' } : undefined} />
}
