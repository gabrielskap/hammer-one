import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { z } from 'zod'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { Badge, Button, ErrorText, Field, Loading, Notice } from '../../ui/components'
import { DatePicker } from '../../ui/DatePicker'
import { dateLabel } from '../records/Records'
import { EmployeeDrawer } from './EmployeeDrawer'
import { EmployeeEditor, PjInvoiceModal, TerminationModal, VacationModal } from './PeopleDialogs'
import { PeopleDirectoryView } from './PeopleDirectoryView'
import { PeopleOffboardingView } from './PeopleOffboardingView'
import { PeopleOnboardingView } from './PeopleOnboardingView'
import { PeopleOverviewView } from './PeopleOverviewView'
import { PeoplePayrollView } from './PeoplePayrollView'
import { PeopleVacationsView } from './PeopleVacationsView'
import {
  balanceSchema, overviewSchema, peopleKey, requestSchema, vacationStatusLabel,
  type Employee, type PeopleSection,
} from './peopleModel'
import './people.css'

const validSections = new Set<PeopleSection>([
  'visao-geral',
  'colaboradores',
  'admissoes',
  'ferias',
  'folha-nf',
  'desligamentos',
])

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit'; employee: Employee }
  | { kind: 'vacation'; employee?: Employee }
  | { kind: 'termination'; employee?: Employee }
  | { kind: 'invoice'; employee?: Employee; competence?: string }
  | undefined

/** Fase 4 (regras provisórias): gestão completa de RH e DP segmentada por submenus responsivos. */
export function PeoplePage({ kind }: { kind?: string }) {
  const overview = useQuery({
    queryKey: peopleKey,
    networkMode: 'always',
    queryFn: () => apiClient.readJson('people', overviewSchema, 'o cadastro de pessoas'),
  })
  const [selectedId, setSelectedId] = useState<string>()
  const [dialog, setDialog] = useState<DialogState>()
  const [notice, setNotice] = useState('')

  if (overview.isPending) return <Loading label="Carregando RH e DP…" />
  const data = overview.data
  if (!data) return <section className="panel"><ErrorText error={overview.error} /></section>

  const section: PeopleSection = kind && validSections.has(kind as PeopleSection) ? (kind as PeopleSection) : 'visao-geral'
  const selectedEmployee = selectedId ? data.employees.find(item => item.id === selectedId) : undefined

  const openCreate = () => { setNotice(''); setDialog({ kind: 'create' }) }
  const openEdit = (employee: Employee) => { setNotice(''); setDialog({ kind: 'edit', employee }) }
  const openVacation = (employee?: Employee) => { setNotice(''); setDialog({ kind: 'vacation', employee }) }
  const openTermination = (employee?: Employee) => { setNotice(''); setDialog({ kind: 'termination', employee }) }
  const openInvoice = (employee?: Employee, competence?: string) => {
    setNotice('')
    setDialog({ kind: 'invoice', employee, competence })
  }

  return (
    <div className="page-stack">
      {notice && <Notice>{notice}</Notice>}

      {section === 'visao-geral' && (
        <PeopleOverviewView
          data={data}
          onNewAdmission={openCreate}
          onSelectEmployee={emp => setSelectedId(emp.id)}
          onInvoice={emp => openInvoice(emp)}
          onNotice={setNotice}
        />
      )}

      {section === 'colaboradores' && (
        <PeopleDirectoryView
          data={data}
          onNewAdmission={openCreate}
          onSelectEmployee={emp => setSelectedId(emp.id)}
          onEdit={openEdit}
          onVacation={emp => openVacation(emp)}
          onInvoice={emp => openInvoice(emp)}
          onTerminate={emp => openTermination(emp)}
        />
      )}

      {section === 'admissoes' && (
        <PeopleOnboardingView
          data={data}
          onNewAdmission={openCreate}
          onSelectEmployee={emp => setSelectedId(emp.id)}
          onNotice={setNotice}
        />
      )}

      {section === 'ferias' && (
        <PeopleVacationsView
          data={data}
          onSelectEmployee={emp => setSelectedId(emp.id)}
          onRequestVacation={openVacation}
          onNotice={setNotice}
        />
      )}

      {section === 'folha-nf' && (
        <PeoplePayrollView
          data={data}
          onSelectEmployee={emp => setSelectedId(emp.id)}
          onInvoice={openInvoice}
        />
      )}

      {section === 'desligamentos' && (
        <PeopleOffboardingView
          data={data}
          onSelectEmployee={emp => setSelectedId(emp.id)}
          onTerminate={openTermination}
        />
      )}

      {selectedEmployee && (
        <EmployeeDrawer
          data={data}
          employee={selectedEmployee}
          onClose={() => setSelectedId(undefined)}
          onEdit={openEdit}
          onVacation={emp => openVacation(emp)}
          onInvoice={emp => openInvoice(emp)}
          onTerminate={emp => openTermination(emp)}
          onNotice={setNotice}
        />
      )}

      {dialog?.kind === 'create' && (
        <EmployeeEditor data={data} onClose={() => setDialog(undefined)} onSaved={setNotice} />
      )}
      {dialog?.kind === 'edit' && (
        <EmployeeEditor data={data} employee={dialog.employee} onClose={() => setDialog(undefined)} onSaved={setNotice} />
      )}
      {dialog?.kind === 'vacation' && (
        <VacationModal data={data} employee={dialog.employee} onClose={() => setDialog(undefined)} onSaved={setNotice} />
      )}
      {dialog?.kind === 'termination' && (
        <TerminationModal data={data} employee={dialog.employee} onClose={() => setDialog(undefined)} onSaved={setNotice} />
      )}
      {dialog?.kind === 'invoice' && (
        <PjInvoiceModal
          data={data}
          employee={dialog.employee}
          defaultCompetence={dialog.competence}
          onClose={() => setDialog(undefined)}
          onSaved={setNotice}
        />
      )}
    </div>
  )
}

const mineSchema = z.union([
  z.object({ eligible: z.literal(false) }),
  z.object({ eligible: z.literal(true), admissionDate: z.string(), balance: balanceSchema, requests: z.array(requestSchema) }),
])

/** Autoatendimento no portal: saldo e pedido de férias da própria pessoa (CLT com cadastro funcional vinculado à conta). */
export function MyVacations() {
  const key = ['me', 'vacations'] as const
  const mine = useQuery({ queryKey: key, networkMode: 'always', queryFn: () => apiClient.readJson('me/vacations', mineSchema, 'suas férias') })
  const [startsOn, setStartsOn] = useState('')
  const [days, setDays] = useState('30')
  const request = useWorkspaceMutation(() => apiClient.write('me/vacations', 'POST', { startsOn, days }), [key, peopleKey])
  if (!mine.data?.eligible) return null
  return (
    <section className="panel page-stack" aria-label="Minhas férias">
      <h2>Minhas férias</h2>
      <p>Saldo disponível: <strong>{mine.data.balance.available} dias</strong></p>
      {mine.data.requests.map(item => (
        <p key={item.id} className="muted row-actions">
          <span>{item.days} dias a partir de {dateLabel(item.startsOn)}</span>
          <Badge tone={item.status === 'approved' ? 'green' : item.status === 'pending' ? 'amber' : 'neutral'}>
            {vacationStatusLabel[item.status] ?? item.status}
          </Badge>
        </p>
      ))}
      <div className="form-grid">
        <DatePicker label="Início" value={startsOn} onValueChange={setStartsOn} />
        <Field label="Dias"><input type="number" min={5} max={30} value={days} onChange={event => setDays(event.target.value)} /></Field>
      </div>
      <ErrorText error={request.error} />
      {request.isSuccess && <Notice>Pedido enviado para aprovação.</Notice>}
      <Button className="self-start" disabled={!startsOn || request.isPending} onClick={() => request.mutate()}>Solicitar férias</Button>
    </section>
  )
}
