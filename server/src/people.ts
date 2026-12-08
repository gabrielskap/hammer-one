import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { activeDate, orgAttributes } from '../../src/domain/access'
import { adminProfileId } from '../../src/domain/authorization'
import { admissionSteps, vacationBalance, vacationSplitBlock, type ContractType, type EmployeeInput } from '../../src/domain/people'
import { Database, transaction } from './database'
import { audit, authorize, readDirectory, requireAccess, requireArea, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import { insertTitle } from './finance'
import type { Actor } from './security'

const people = 'rh-dp.colaboradores'
const vacations = 'rh-dp.ferias'
const pay = 'rh-dp.remuneracao'
const scoped = (access: Pick<DirectoryAccess, 'org'>, unitId: string) => orgAttributes(unitId, access.org)

type EmployeeRow = {
  id: string; name: string; cpf: string; contractType: ContractType; role: string; unitId: string; unitName: string; userId: string | null
  admissionDate: string; weeklyHours: number; pay: string; pjCnpj: string | null; terminationDate: string | null; terminationReason: string | null
}

const employeeSelect = `
  SELECT e.id, e.name, e.cpf, e.contract_type AS "contractType", e.role, e.unit_id AS "unitId", u.name AS "unitName", e.user_id AS "userId",
    to_char(e.admission_date, 'YYYY-MM-DD') AS "admissionDate", e.weekly_hours AS "weeklyHours", e.pay::text AS pay, e.pj_cnpj AS "pjCnpj",
    to_char(e.termination_date, 'YYYY-MM-DD') AS "terminationDate", e.termination_reason AS "terminationReason"
  FROM hammer_one.employees e JOIN hammer_one.units u ON u.id = e.unit_id`

async function takenDays(db: PoolClient, employeeIds: string[]) {
  const { rows } = await db.query<{ employeeId: string; id: string; startsOn: string; days: number; status: string; requestedBy: string }>(`
    SELECT employee_id AS "employeeId", id, to_char(starts_on, 'YYYY-MM-DD') AS "startsOn", days, status, requested_by AS "requestedBy"
    FROM hammer_one.vacation_requests WHERE employee_id = ANY($1::text[]) ORDER BY starts_on
  `, [employeeIds])
  return rows
}

/** CPF mascarado fora da equipe de DP: só os 3 primeiros e os 2 últimos dígitos. */
const maskCpf = (cpf: string) => `${cpf.slice(0, 3)}.***.***-${cpf.slice(9)}`

@Injectable()
export class PeopleService {
  constructor(private readonly database: Database) {}

  async overview(actor: Actor) {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireArea(access, 'rh-dp')
      requireAccess(access.hasAction(people, 'read'))
      const { rows } = await db.query<EmployeeRow>(`${employeeSelect} ORDER BY e.name`)
      const visible = rows.filter(row => access.can(people, 'read', scoped(access, row.unitId)))
      const requests = await takenDays(db, visible.map(row => row.id))
      const { rows: steps } = await db.query<{ employeeId: string; position: number; step: string; doneAt: Date | null }>(`
        SELECT employee_id AS "employeeId", position, step, done_at AS "doneAt" FROM hammer_one.admission_steps
        WHERE employee_id = ANY($1::text[]) ORDER BY position
      `, [visible.map(row => row.id)])
      const pjVisibleIds = visible
        .filter(row => row.contractType === 'pj' && access.can(pay, 'read', scoped(access, row.unitId)))
        .map(row => row.id)
      const { rows: pjInvoices } = pjVisibleIds.length
        ? await db.query<{
            id: string; employeeId: string; competence: string; amount: string; documentRef: string;
            financeTitleId: string; titleStatus: string; approvalStatus: string; issueDate: string
          }>(`
            SELECT i.id, i.employee_id AS "employeeId", i.competence, i.amount::text AS amount,
              i.document_ref AS "documentRef", i.finance_title_id AS "financeTitleId",
              t.status AS "titleStatus", t.approval_status AS "approvalStatus",
              to_char(t.issue_date, 'YYYY-MM-DD') AS "issueDate"
            FROM hammer_one.pj_invoices i
            JOIN hammer_one.finance_titles t ON t.id = i.finance_title_id
            WHERE i.employee_id = ANY($1::text[])
            ORDER BY i.competence DESC, t.issue_date DESC
          `, [pjVisibleIds])
        : { rows: [] }
      const today = activeDate(access.settings.timeZone)
      const units = access.org.filter(unit => unit.active && unit.type !== 'project' && unit.type !== 'position')
        .filter(unit => access.can(people, 'create', scoped(access, unit.id))).map(unit => ({ id: unit.id, name: unit.name }))
      return {
        today,
        employees: visible.map(row => {
          const scope = scoped(access, row.unitId)
          const seesPay = access.can(pay, 'read', scope)
          const canApproveVacation = access.can(vacations, 'approve', scope)
          const own = requests.filter(item => item.employeeId === row.id)
          return {
            ...row, cpf: seesPay ? row.cpf : maskCpf(row.cpf), pay: seesPay ? row.pay : undefined,
            vacation: row.contractType === 'clt' ? vacationBalance(row.admissionDate, today, own.filter(item => item.status === 'approved').map(item => item.days)) : undefined,
            vacationRequests: own.map(item => ({
              id: item.id, startsOn: item.startsOn, days: item.days, status: item.status,
              canDecide: item.status === 'pending' && canApproveVacation && item.requestedBy !== actor.id && row.userId !== actor.id,
            })),
            steps: steps.filter(item => item.employeeId === row.id).map(item => ({ position: item.position, step: item.step, done: Boolean(item.doneAt) })),
            canEdit: !row.terminationDate && access.can(people, 'update', scope),
            canApproveVacation,
          }
        }),
        pjInvoices,
        units,
        users: access.users.filter(user => user.active).map(user => ({ id: user.id, name: user.name })),
        canCreate: units.length > 0,
        seesPay: access.hasAction(pay, 'read'),
      }
    }, true)
  }

  async save(actor: Actor, input: EmployeeInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'rh-dp')
      const scope = scoped(access, input.unitId)
      requireAccess(access.can(people, 'read', scope) && access.can(people, id ? 'update' : 'create', scope))
      requireAccess(access.can(pay, 'update', scope))
      if (input.userId && !access.users.some(user => user.id === input.userId)) throw new BadRequestException('Selecione uma conta existente.')
      const values = [input.name, input.cpf.replace(/\D/g, ''), input.contractType, input.role, input.unitId, input.userId || null, input.admissionDate,
        input.weeklyHours, input.pay, input.contractType === 'pj' ? input.pjCnpj.replace(/\D/g, '') : null]
      if (id) {
        const { rows: [current] } = await db.query<{ unitId: string; terminated: boolean }>(
          'SELECT unit_id AS "unitId", termination_date IS NOT NULL AS terminated FROM hammer_one.employees WHERE id=$1 FOR UPDATE', [id])
        if (!current) throw new NotFoundException('Colaborador não encontrado.')
        requireAccess(access.can(people, 'update', scoped(access, current.unitId)))
        if (current.terminated) throw new ConflictException('Colaboradores desligados não podem ser editados.')
        await db.query(`
          UPDATE hammer_one.employees SET name=$1, cpf=$2, contract_type=$3, role=$4, unit_id=$5, user_id=$6, admission_date=$7, weekly_hours=$8,
            pay=$9, pj_cnpj=$10 WHERE id=$11
        `, [...values, id])
        await audit(db, actor, 'people', 'Cadastro funcional atualizado', input.name, { employeeId: id })
        return
      }
      const employeeId = randomUUID()
      await db.query(`
        INSERT INTO hammer_one.employees (name, cpf, contract_type, role, unit_id, user_id, admission_date, weekly_hours, pay, pj_cnpj, id, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      `, [...values, employeeId, actor.id])
      for (const [position, step] of admissionSteps[input.contractType].entries()) {
        await db.query('INSERT INTO hammer_one.admission_steps (employee_id, position, step) VALUES ($1,$2,$3)', [employeeId, position, step])
      }
      await audit(db, actor, 'people', 'Admissão iniciada', `${input.name} · ${input.contractType.toUpperCase()}`, { employeeId })
    })
  }

  private async locked(db: PoolClient, access: DirectoryAccess, id: string) {
    const { rows: [employee] } = await db.query<EmployeeRow>(`${employeeSelect} WHERE e.id = $1 FOR UPDATE OF e`, [id])
    if (!employee) throw new NotFoundException('Colaborador não encontrado.')
    requireArea(access, 'rh-dp')
    requireAccess(access.can(people, 'read', scoped(access, employee.unitId)))
    return employee
  }

  async completeStep(actor: Actor, id: string, position: number) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const employee = await this.locked(db, access, id)
      requireAccess(access.can(people, 'update', scoped(access, employee.unitId)))
      const { rowCount } = await db.query(`
        UPDATE hammer_one.admission_steps SET done_at=now(), done_by=$1 WHERE employee_id=$2 AND position=$3 AND done_at IS NULL
      `, [actor.id, id, position])
      if (!rowCount) throw new ConflictException('Etapa inexistente ou já concluída.')
      await audit(db, actor, 'people', 'Etapa de admissão concluída', `${employee.name} · etapa ${position + 1}`, { employeeId: id })
    })
  }

  async terminate(actor: Actor, id: string, input: { date: string; reason: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const employee = await this.locked(db, access, id)
      requireAccess(access.can(people, 'update', scoped(access, employee.unitId)))
      if (employee.terminationDate) throw new ConflictException('O colaborador já foi desligado.')
      if (input.date < employee.admissionDate) throw new BadRequestException('O desligamento não pode ser anterior à admissão.')
      if (employee.userId === actor.id) throw new ForbiddenException('Registre o próprio desligamento por outra conta.')
      const account = access.users.find(user => user.id === employee.userId)
      if (account?.profileIds.includes(adminProfileId)) {
        throw new BadRequestException('Retire o perfil de administração da conta antes de registrar o desligamento.')
      }
      await db.query('UPDATE hammer_one.employees SET termination_date=$1, termination_reason=$2 WHERE id=$3', [input.date, input.reason, id])
      // A conta de acesso vinculada é desativada no mesmo ato, e suas sessões são encerradas.
      if (employee.userId) {
        await db.query('UPDATE hammer_one.users SET active=false WHERE id=$1', [employee.userId])
        await db.query('DELETE FROM hammer_one.sessions WHERE user_id=$1', [employee.userId])
      }
      await audit(db, actor, 'people', 'Desligamento registrado', `${employee.name} · ${input.date}`, { employeeId: id })
    })
  }

  /** Pedido de férias: pelo DP ou pela própria pessoa no portal. A aprovação é de outra conta com permissão de férias. */
  async requestVacation(actor: Actor, input: { startsOn: string; days: number }, employeeId?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const { rows: [employee] } = await db.query<EmployeeRow>(`${employeeSelect} WHERE ${employeeId ? 'e.id = $1' : 'e.user_id = $1'} FOR UPDATE OF e`,
        [employeeId ?? actor.id])
      if (!employee) throw new NotFoundException('Cadastro funcional não encontrado.')
      if (employeeId) requireAccess(access.can(people, 'update', scoped(access, employee.unitId)))
      if (employee.contractType !== 'clt') throw new BadRequestException('Férias se aplicam a colaboradores CLT.')
      if (employee.terminationDate) throw new ConflictException('Colaborador desligado.')
      const requests = await takenDays(db, [employee.id])
      const balance = vacationBalance(employee.admissionDate, activeDate(access.settings.timeZone),
        requests.filter(item => item.status === 'approved').map(item => item.days))
      const pending = requests.filter(item => item.status === 'pending').reduce((sum, item) => sum + item.days, 0)
      if (input.days + pending > balance.available) throw new BadRequestException(`Saldo disponível: ${balance.available - pending} dias.`)
      const period = balance.periods.find(item => item.days > 0)
      const used = period ? 30 - period.days : 0
      const block = vacationSplitBlock([...(used ? [used] : []), input.days])
      if (block) throw new BadRequestException(block)
      const id = randomUUID()
      await db.query('INSERT INTO hammer_one.vacation_requests (id, employee_id, starts_on, days, requested_by) VALUES ($1,$2,$3,$4,$5)',
        [id, employee.id, input.startsOn, input.days, actor.id])
      await audit(db, actor, 'people', 'Férias solicitadas', `${employee.name} · ${input.days} dias a partir de ${input.startsOn}`, { employeeId: employee.id })
    })
  }

  async decideVacation(actor: Actor, requestId: string, decision: 'approved' | 'rejected') {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const { rows: [request] } = await db.query<{ employeeId: string; requestedBy: string; status: string; userId: string | null; unitId: string; name: string }>(`
        SELECT v.employee_id AS "employeeId", v.requested_by AS "requestedBy", v.status, e.user_id AS "userId", e.unit_id AS "unitId", e.name
        FROM hammer_one.vacation_requests v JOIN hammer_one.employees e ON e.id = v.employee_id WHERE v.id=$1 FOR UPDATE OF v
      `, [requestId])
      if (!request) throw new NotFoundException('Pedido de férias não encontrado.')
      requireArea(access, 'rh-dp')
      requireAccess(access.can(vacations, 'approve', scoped(access, request.unitId)))
      if (request.requestedBy === actor.id || request.userId === actor.id) throw new ForbiddenException('A aprovação das próprias férias é bloqueada.')
      if (request.status !== 'pending') throw new ConflictException('Este pedido já foi decidido.')
      await db.query('UPDATE hammer_one.vacation_requests SET status=$1, decided_by=$2, decided_at=now() WHERE id=$3', [decision, actor.id, requestId])
      await audit(db, actor, 'people', decision === 'approved' ? 'Férias aprovadas' : 'Férias recusadas', request.name, { employeeId: request.employeeId })
    })
  }

  async myVacation(actor: Actor) {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      const { rows: [employee] } = await db.query<EmployeeRow>(`${employeeSelect} WHERE e.user_id = $1 AND e.termination_date IS NULL`, [actor.id])
      if (!employee || employee.contractType !== 'clt') return { eligible: false as const }
      const requests = await takenDays(db, [employee.id])
      return {
        eligible: true as const, admissionDate: employee.admissionDate,
        balance: vacationBalance(employee.admissionDate, activeDate(access.settings.timeZone), requests.filter(item => item.status === 'approved').map(item => item.days)),
        requests: requests.map(item => ({ id: item.id, startsOn: item.startsOn, days: item.days, status: item.status })),
      }
    }, true)
  }

  /** NF mensal do prestador PJ: gera a conta a pagar na categoria de pessoal, sujeita às aprovações do financeiro. */
  async pjInvoice(actor: Actor, id: string, input: { competence: string; amount: string; documentRef: string; dueDate: string }) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const employee = await this.locked(db, access, id)
      requireAccess(access.can(people, 'update', scoped(access, employee.unitId)) && access.can(pay, 'read', scoped(access, employee.unitId)))
      if (employee.contractType !== 'pj') throw new BadRequestException('Notas fiscais de prestador se aplicam a PJ.')
      const issueDate = activeDate(access.settings.timeZone)
      const titleId = await insertTitle(db, actor, {
        kind: 'payable', counterparty: `${employee.name} (PJ)`, categoryId: 'cat-pessoal', unitId: employee.unitId, documentRef: input.documentRef,
        description: `Prestação de serviços PJ · competência ${input.competence}`, total: input.amount, issueDate,
        firstDueDate: input.dueDate < issueDate ? issueDate : input.dueDate, installments: 1,
      })
      await db.query(`
        INSERT INTO hammer_one.pj_invoices (id, employee_id, competence, amount, document_ref, finance_title_id) VALUES ($1,$2,$3,$4,$5,$6)
      `, [randomUUID(), id, input.competence, input.amount, input.documentRef, titleId])
      await audit(db, actor, 'people', 'NF de prestador PJ lançada', `${employee.name} · ${input.competence}`, { employeeId: id, financeTitleId: titleId })
    })
  }
}
