import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useApp } from '../../app/context'
import { activeDate } from '../../domain/access'
import { financeOverviewSchema, type TitleKind } from '../../domain/finance-titles'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { ConfirmDialog, ErrorText, Loading, Notice } from '../../ui/components'
import { FinanceCategoriesView } from './FinanceCategoriesView'
import {
  BankAccountEditorModal, CategoryEditorModal, SettleInstallmentDialog, TitleDetailDrawer, TitleEditorModal,
} from './FinanceDialogs'
import { FinanceOverviewView } from './FinanceOverviewView'
import { FinanceReconciliationView } from './FinanceReconciliationView'
import { FinanceTitlesView } from './FinanceTitlesView'
import {
  brl, financeOverviewKey, type FinanceInstallment, type FinanceSection, type FinanceTitle,
} from './financeModel'
import './finance.css'

export { financeOverviewKey }

const validSections = new Set<FinanceSection>([
  'visao-geral',
  'todos-os-lancamentos',
  'contas-a-pagar',
  'contas-a-receber',
  'conciliacao-bancaria',
  'centros-custo-categorias',
])

type DialogState =
  | { kind: 'createTitle'; defaultKind?: TitleKind }
  | { kind: 'editTitle'; title: FinanceTitle }
  | { kind: 'settle'; title?: FinanceTitle; installment: FinanceInstallment; statement?: { id: string; date: string } }
  | { kind: 'confirmReject'; title: FinanceTitle }
  | { kind: 'confirmCancel'; title: FinanceTitle }
  | { kind: 'newCategory' }
  | { kind: 'newBankAccount' }
  | undefined

export function useFinanceOverview(enabled = true) {
  return useQuery({
    queryKey: financeOverviewKey,
    enabled,
    networkMode: 'always',
    queryFn: () => apiClient.readJson('finance', financeOverviewSchema, 'o financeiro'),
  })
}

/** Módulo Financeiro segmentado em submenus responsivos: fluxo de caixa, lançamentos, pagar, receber, conciliação e classificações. */
export function FinancePage({ kind }: { kind?: string }) {
  const { state } = useApp()
  const overview = useFinanceOverview()
  const [selectedTitleId, setSelectedTitleId] = useState<string>()
  const [dialog, setDialog] = useState<DialogState>()
  const [notice, setNotice] = useState('')

  const decide = useWorkspaceMutation(
    (input: { id: string; decision: 'approved' | 'rejected' }) =>
      apiClient.write(`finance/titles/${encodeURIComponent(input.id)}/decision`, 'PATCH', { decision: input.decision }),
    [financeOverviewKey],
  )
  const cancel = useWorkspaceMutation(
    (id: string) => apiClient.write(`finance/titles/${encodeURIComponent(id)}/cancel`, 'PATCH', {}),
    [financeOverviewKey],
  )

  if (overview.isPending) return <Loading label="Carregando financeiro…" />
  const data = overview.data
  if (!data) return <section className="panel"><ErrorText error={overview.error} /></section>

  const today = activeDate(state.settings.timeZone)
  const section: FinanceSection = kind && validSections.has(kind as FinanceSection) ? (kind as FinanceSection) : 'visao-geral'
  const selectedTitle = selectedTitleId ? data.titles.find(item => item.id === selectedTitleId) : undefined

  const handleApprove = (title: FinanceTitle) => {
    setNotice('')
    decide.mutate(
      { id: title.id, decision: 'approved' },
      { onSuccess: () => setNotice(`Aprovação registrada para ${title.counterparty}.`) },
    )
  }

  return (
    <div className="page-stack">
      {notice && <Notice>{notice}</Notice>}
      <ErrorText error={decide.error ?? cancel.error} />

      {section === 'visao-geral' && (
        <FinanceOverviewView
          data={data}
          today={today}
          deciding={decide.isPending}
          onCreateTitle={() => {
            setNotice('')
            setDialog({ kind: 'createTitle' })
          }}
          onSelectTitle={title => setSelectedTitleId(title.id)}
          onApprove={handleApprove}
          onReject={title => {
            setNotice('')
            setDialog({ kind: 'confirmReject', title })
          }}
          onSettle={(title, installment) => {
            setNotice('')
            setDialog({ kind: 'settle', title, installment })
          }}
        />
      )}

      {(section === 'todos-os-lancamentos' || section === 'contas-a-pagar' || section === 'contas-a-receber') && (
        <FinanceTitlesView
          data={data}
          mode={section === 'contas-a-pagar' ? 'payable' : section === 'contas-a-receber' ? 'receivable' : 'all'}
          today={today}
          deciding={decide.isPending}
          onCreateTitle={defaultKind => {
            setNotice('')
            setDialog({ kind: 'createTitle', defaultKind })
          }}
          onSelectTitle={title => setSelectedTitleId(title.id)}
          onEditTitle={title => {
            setNotice('')
            setDialog({ kind: 'editTitle', title })
          }}
          onApproveTitle={handleApprove}
          onRejectTitle={title => {
            setNotice('')
            setDialog({ kind: 'confirmReject', title })
          }}
          onCancelTitle={title => {
            setNotice('')
            setDialog({ kind: 'confirmCancel', title })
          }}
          onSettleInstallment={(title, installment) => {
            setNotice('')
            setDialog({ kind: 'settle', title, installment })
          }}
        />
      )}

      {section === 'conciliacao-bancaria' && (
        <FinanceReconciliationView
          data={data}
          today={today}
          onSettleFromStatement={(installment, statement) => {
            setNotice('')
            setDialog({ kind: 'settle', installment, statement })
          }}
          onOpenBankAccountModal={() => {
            setNotice('')
            setDialog({ kind: 'newBankAccount' })
          }}
          onSelectTitle={title => setSelectedTitleId(title.id)}
        />
      )}

      {section === 'centros-custo-categorias' && (
        <FinanceCategoriesView
          data={data}
          today={today}
          onOpenCategoryModal={() => {
            setNotice('')
            setDialog({ kind: 'newCategory' })
          }}
        />
      )}

      {selectedTitle && (
        <TitleDetailDrawer
          data={data}
          title={selectedTitle}
          today={today}
          deciding={decide.isPending}
          onClose={() => setSelectedTitleId(undefined)}
          onEdit={title => setDialog({ kind: 'editTitle', title })}
          onSettle={(title, installment) => setDialog({ kind: 'settle', title, installment })}
          onApprove={handleApprove}
          onReject={title => setDialog({ kind: 'confirmReject', title })}
          onCancel={title => setDialog({ kind: 'confirmCancel', title })}
        />
      )}

      {dialog?.kind === 'createTitle' && (
        <TitleEditorModal
          data={data}
          defaultKind={dialog.defaultKind}
          today={today}
          onClose={() => setDialog(undefined)}
          onSaved={setNotice}
        />
      )}

      {dialog?.kind === 'editTitle' && (
        <TitleEditorModal
          data={data}
          title={dialog.title}
          today={today}
          onClose={() => setDialog(undefined)}
          onSaved={setNotice}
        />
      )}

      {dialog?.kind === 'settle' && (
        <SettleInstallmentDialog
          data={data}
          title={dialog.title}
          installment={dialog.installment}
          statement={dialog.statement}
          today={today}
          onClose={() => setDialog(undefined)}
          onSettled={setNotice}
        />
      )}

      {dialog?.kind === 'confirmReject' && (
        <ConfirmDialog
          title="Reprovar título"
          description={`Confirmar a reprovação de "${dialog.title.counterparty}" no valor de ${brl(dialog.title.total)}? O título não poderá ser baixado até ser revisado.`}
          confirm="Reprovar título"
          pending={decide.isPending}
          error={decide.error}
          onClose={() => setDialog(undefined)}
          onConfirm={() =>
            decide.mutate(
              { id: dialog.title.id, decision: 'rejected' },
              {
                onSuccess: () => {
                  setNotice(`Título "${dialog.title.counterparty}" reprovado.`)
                  setDialog(undefined)
                },
              },
            )
          }
        />
      )}

      {dialog?.kind === 'confirmCancel' && (
        <ConfirmDialog
          title="Cancelar título"
          description={`Tem certeza de que deseja cancelar "${dialog.title.counterparty}" (${brl(dialog.title.total)})? Esta ação é irreversível e impede futuras baixas.`}
          confirm="Cancelar título"
          pending={cancel.isPending}
          error={cancel.error}
          onClose={() => setDialog(undefined)}
          onConfirm={() =>
            cancel.mutate(dialog.title.id, {
              onSuccess: () => {
                setNotice(`Título "${dialog.title.counterparty}" cancelado.`)
                setDialog(undefined)
              },
            })
          }
        />
      )}

      {dialog?.kind === 'newCategory' && (
        <CategoryEditorModal onClose={() => setDialog(undefined)} onSaved={setNotice} />
      )}

      {dialog?.kind === 'newBankAccount' && (
        <BankAccountEditorModal onClose={() => setDialog(undefined)} onSaved={setNotice} />
      )}
    </div>
  )
}
