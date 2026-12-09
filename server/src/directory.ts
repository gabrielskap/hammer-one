import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common'
import type { Pool, PoolClient } from 'pg'
import { activeDate, evaluateAccess, orgAncestors, subjectAttributes, type Attributes } from '../../src/domain/access'
import type { Action, AreaId } from '../../src/domain/catalog'
import type { Activity, AuditMetadata, OrgUnit, Profile, Settings, User } from '../../src/domain/model'
import { adminProfileId } from '../../src/domain/authorization'
import { transaction } from './database'
import type { Actor } from './security'

export async function readDirectory(db: PoolClient) {
  const { rows: [settings] } = await db.query<Settings>(`
    SELECT workspace_name AS "workspaceName", time_zone AS "timeZone"
    FROM hammer_one.workspace_settings WHERE singleton
  `)
  const { rows: org } = await db.query<OrgUnit>(`
    SELECT id, name, code, type, COALESCE(parent_id, '') AS "parentId", active
    FROM hammer_one.units ORDER BY name, id
  `)
  const { rows: profiles } = await db.query<Profile>('SELECT id, name, description, active, grants FROM hammer_one.profiles ORDER BY name, id')
  const { rows: accounts } = await db.query<Omit<User, 'identity'> & { identity: User['identity'] | null }>(`
    SELECT u.id, u.name, u.email, u.unit_id AS "organizationId", u.active,
      CASE WHEN u.oidc_issuer IS NOT NULL THEN
        jsonb_build_object('issuer', u.oidc_issuer, 'subject', u.oidc_subject, 'confirmed', u.oidc_confirmed_at IS NOT NULL) END AS identity,
      ARRAY(SELECT up.profile_id FROM hammer_one.user_profiles up WHERE up.user_id = u.id ORDER BY up.profile_id) AS "profileIds"
    FROM hammer_one.users u ORDER BY u.name, u.id
  `)
  return { org, profiles, settings, users: accounts.map(({ identity, ...account }) => ({ ...account, identity: identity ?? undefined })) }
}

export function authorize(directory: Awaited<ReturnType<typeof readDirectory>>, actor: Actor) {
  const user = directory.users.find(item => item.id === actor.id)
  const profiles = directory.profiles.filter(item => item.active && user?.profileIds.includes(item.id))
  if (!user?.active || !directory.org.some(unit => unit.id === user.organizationId && unit.active) || !profiles.length) {
    throw new UnauthorizedException('Sua sessão expirou.')
  }
  const subject = subjectAttributes(user, directory.org)
  const date = activeDate(directory.settings.timeZone)
  return {
    ...directory, user, assignedProfiles: profiles, admin: profiles.some(profile => profile.id === adminProfileId),
    can: (resource: string, action: Action, target: Attributes = {}) => evaluateAccess(profiles, { resource, action, target }, subject, date).allowed,
    hasAction: (resource: string, action: Action) => profiles.some(profile => profile.grants.some(grant =>
      grant.resource === resource && grant.actions.includes(action) && (!grant.expiresOn || grant.expiresOn >= date))),
  }
}

export type DirectoryAccess = ReturnType<typeof authorize>

export function assignable(access: DirectoryAccess, member: User) {
  return access.admin || orgAncestors(member.organizationId, access.org).some(unit => unit.id === access.user.organizationId)
}

export function requireArea(access: DirectoryAccess, area: AreaId, target?: Attributes) {
  requireAccess(access.can(area, 'read', target))
}

export function requireAccess(allowed: boolean) {
  if (!allowed) throw new ForbiddenException('A sua conta não pode executar esta operação.')
}

export async function lockAccess(db: PoolClient) {
  await db.query('SELECT pg_advisory_xact_lock(24507002)')
}

export async function requireSession(db: PoolClient, actor: Actor) {
  const session = await db.query(`
    SELECT 1 FROM hammer_one.sessions WHERE token_hash = $1 AND user_id = $2 AND expires_at > now()
  `, [actor.sessionHash, actor.id])
  if (!session.rowCount) throw new UnauthorizedException('Sua sessão expirou.')
}

export async function writeWithAccess<T>(pool: Pool, actor: Actor, work: (db: PoolClient, access: DirectoryAccess) => Promise<T>) {
  try {
    return await transaction(pool, async db => {
      await lockAccess(db)
      await requireSession(db, actor)
      return work(db, authorize(await readDirectory(db), actor))
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      if ('constraint' in error && error.constraint === 'users_corporate_identity') {
        throw new ConflictException('Esta identidade corporativa já está vinculada a outra conta.')
      }
      throw new ConflictException('Já existe um registro com o mesmo e-mail, nome de perfil ou código.')
    }
    throw error
  }
}

const auditColumns = {
  projectId: 'project_id', taskId: 'task_id', hoursId: 'hours_id', recordId: 'record_id', requestId: 'request_id', importId: 'import_id',
  financeTitleId: 'finance_title_id', purchaseId: 'purchase_id', contractId: 'contract_id', employeeId: 'employee_id',
} as const

/** Grava o evento na transação da operação. As referências usadas viram colunas; as demais ficam nulas. */
export async function audit(db: PoolClient, actor: Pick<Actor, 'id'>, category: Activity['category'], title: string, detail: string,
  references: Partial<Record<keyof typeof auditColumns, string>> = {}, metadata: AuditMetadata = {}) {
  const used = (Object.keys(auditColumns) as (keyof typeof auditColumns)[]).filter(key => references[key])
  const columns = ['actor_id', 'category', 'title', 'detail', 'metadata', ...used.map(key => auditColumns[key])]
  const values = [actor.id, category, title, detail, JSON.stringify(metadata), ...used.map(key => references[key])]
  const placeholders = values.map((_, index) => `$${index + 1}`).join(', ')
  await db.query(`INSERT INTO hammer_one.audit_events (${columns.join(', ')}) VALUES (${placeholders})`, values)
}
