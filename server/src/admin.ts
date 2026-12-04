import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { orgAncestors } from '../../src/domain/access'
import { isDemoEmail, parentTypes, type AccountInput, type OrgInput, type ProfileInput, type User } from '../../src/domain/model'
import { pilotAdminId, pilotProfileActions, pilotScopeAllowed } from '../../src/domain/pilot'
import { Database } from './database'
import { AuthConfig, hasUsableAdmin } from './auth-config'
import { audit, requireAccess, writeWithAccess } from './directory'
import { hashPassword, type Actor } from './security'

@Injectable()
export class AdminService {
  constructor(private readonly database: Database, private readonly auth: AuthConfig) {}

  private async keepAdministrator(db: PoolClient) {
    if (!await hasUsableAdmin(db, this.auth)) {
      throw new ConflictException('Mantenha um administrador ativo com senha local habilitada ou login corporativo confirmado.')
    }
  }

  private accountIdentity(input: AccountInput, user?: User) {
    const issuer = this.auth.options.issuer
    if (input.identitySubject !== undefined && !issuer) throw new BadRequestException('Habilite o login corporativo para alterar este vínculo.')
    const identity = input.identitySubject === undefined ? user?.identity :
      input.identitySubject && issuer ? { issuer, subject: input.identitySubject } : undefined
    if (identity) {
      if (input.password) throw new BadRequestException('Contas corporativas usam a senha gerenciada no provedor.')
    } else {
      if (!this.auth.password) throw new BadRequestException('Informe a identidade da conta no provedor corporativo.')
      if (!isDemoEmail(input.email)) throw new BadRequestException('Use um e-mail fictício em contas com senha local.')
      if ((!user || user.identity) && !input.password) throw new BadRequestException('Informe uma senha inicial.')
    }
    return identity
  }

  async saveUser(actor: Actor, input: AccountInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('users', id ? 'update' : 'create'))
      const user = access.users.find(item => item.id === id)
      if (id && !user) throw new NotFoundException('Usuário não encontrado.')
      const identity = this.accountIdentity(input, user)
      const identityChanged = user?.identity?.issuer !== identity?.issuer || user?.identity?.subject !== identity?.subject
      if (!access.org.some(unit => unit.id === input.organizationId && unit.active && unit.type !== 'project')) {
        throw new BadRequestException('Selecione uma unidade organizacional ativa.')
      }
      const profileIds = [...new Set(input.profileIds)].sort()
      const profiles = access.profiles.filter(item => profileIds.includes(item.id))
      if (profiles.length !== profileIds.length || !profiles.some(item => item.active) ||
          profiles.some(item => !item.active && !user?.profileIds.includes(item.id))) {
        throw new BadRequestException('Selecione pelo menos um perfil ativo.')
      }
      const userId = id ?? randomUUID()
      const passwordHash = input.password ? await hashPassword(input.password) : null
      if (user) {
        await db.query(`
          UPDATE hammer_pilot.users SET name = $1, email = $2, unit_id = $3,
            password_hash = CASE WHEN $5::text IS NULL THEN COALESCE($4, password_hash) END,
            oidc_confirmed_at = CASE WHEN NOT $8::boolean THEN oidc_confirmed_at END,
            oidc_issuer = $5, oidc_subject = $6 WHERE id = $7
        `, [input.name, input.email, input.organizationId, passwordHash, identity?.issuer ?? null, identity?.subject ?? null, userId, identityChanged])
      } else {
        await db.query(`
          INSERT INTO hammer_pilot.users (name,email,unit_id,password_hash,oidc_issuer,oidc_subject,id) VALUES ($1,$2,$3,$4,$5,$6,$7)
        `, [input.name, input.email, input.organizationId, passwordHash, identity?.issuer ?? null, identity?.subject ?? null, userId])
      }
      const profilesChanged = !user || profileIds.join(',') !== user.profileIds.join(',')
      if (profilesChanged) {
        await db.query('DELETE FROM hammer_pilot.user_profiles WHERE user_id = $1', [userId])
        await db.query('INSERT INTO hammer_pilot.user_profiles (user_id, profile_id) SELECT $1, unnest($2::text[])', [userId, profileIds])
      }
      if (profilesChanged || identityChanged) await this.keepAdministrator(db)
      if (user && (profilesChanged || identityChanged || passwordHash || user.email !== input.email || user.organizationId !== input.organizationId)) {
        await db.query('DELETE FROM hammer_pilot.sessions WHERE user_id = $1', [userId])
      }
      await audit(db, actor, 'users', user ? 'Usuário atualizado' : 'Usuário cadastrado', input.name)
      if (identityChanged) await audit(db, actor, 'users', identity ? 'Identidade corporativa vinculada' : 'Identidade corporativa removida', input.name)
    })
  }

  async setUserActive(actor: Actor, id: string, active: boolean) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('users', 'deactivate'))
      const user = access.users.find(item => item.id === id)
      if (!user) throw new NotFoundException('Usuário não encontrado.')
      if (user.active === active) return
      if (active && (!access.org.some(unit => unit.id === user.organizationId && unit.active) ||
        !access.profiles.some(item => item.active && user.profileIds.includes(item.id)))) {
        throw new ConflictException('Vincule uma unidade e um perfil ativos antes de reativar a conta.')
      }
      if (active && (user.identity ? user.identity.issuer !== this.auth.options.issuer : !this.auth.password)) {
        throw new ConflictException('Configure um login habilitado para a conta antes de reativá-la.')
      }
      await db.query('UPDATE hammer_pilot.users SET active = $1 WHERE id = $2', [active, id])
      if (!active) {
        await this.keepAdministrator(db)
        await db.query('DELETE FROM hammer_pilot.sessions WHERE user_id = $1', [id])
      }
      await audit(db, actor, 'users', active ? 'Usuário reativado' : 'Usuário desativado', user.name)
    })
  }

  async saveProfile(actor: Actor, input: ProfileInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('profiles', id ? 'update' : 'create') && id !== pilotAdminId)
      if (id && !access.profiles.some(item => item.id === id)) throw new NotFoundException('Perfil não encontrado.')
      for (const grant of input.grants) {
        const allowedActions = pilotProfileActions[grant.resource]
        if (!allowedActions || grant.actions.some(action => !allowedActions.includes(action)) ||
            (!pilotScopeAllowed(grant.resource) && grant.scope.length)) {
          throw new BadRequestException('Selecione um recurso, uma ação e um escopo disponíveis no piloto.')
        }
        for (const condition of grant.scope) {
          if (condition.mode !== 'value') continue
          const valid = condition.dimension === 'owner' ? access.users.some(item => item.id === condition.value) :
            access.org.some(item => item.id === condition.value && (condition.dimension === 'unit' || item.type === condition.dimension))
          if (!valid) throw new BadRequestException('O valor escolhido não corresponde ao atributo.')
        }
      }
      if (id) await db.query('UPDATE hammer_pilot.profiles SET name = $1, description = $2, grants = $3 WHERE id = $4',
        [input.name, input.description, JSON.stringify(input.grants), id])
      else await db.query('INSERT INTO hammer_pilot.profiles (name, description, grants, id) VALUES ($1,$2,$3,$4)',
        [input.name, input.description, JSON.stringify(input.grants), randomUUID()])
      await audit(db, actor, 'profiles', id ? 'Perfil atualizado' : 'Perfil cadastrado', input.name)
    })
  }

  async setProfileActive(actor: Actor, id: string, active: boolean) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('profiles', 'deactivate') && id !== pilotAdminId)
      const profile = access.profiles.find(item => item.id === id)
      if (!profile) throw new NotFoundException('Perfil não encontrado.')
      if (profile.active === active) return
      await db.query('UPDATE hammer_pilot.profiles SET active = $1 WHERE id = $2', [active, id])
      if (!active) await db.query(`
        DELETE FROM hammer_pilot.sessions s
        WHERE EXISTS (SELECT 1 FROM hammer_pilot.user_profiles up WHERE up.user_id = s.user_id AND up.profile_id = $1)
          AND NOT EXISTS (
            SELECT 1 FROM hammer_pilot.user_profiles up JOIN hammer_pilot.profiles p ON up.profile_id = p.id
            WHERE up.user_id = s.user_id AND p.active
          )
      `, [id])
      await audit(db, actor, 'profiles', active ? 'Perfil reativado' : 'Perfil desativado', profile.name)
    })
  }

  async saveUnit(actor: Actor, input: OrgInput, id?: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('organization', id ? 'update' : 'create'))
      const unit = access.org.find(item => item.id === id)
      if (id && !unit) throw new NotFoundException('Unidade não encontrada.')
      if (input.type === 'project' || unit?.type === 'project') throw new BadRequestException('Gerencie projetos no módulo Projetos e Operações.')
      if (unit && unit.type !== input.type) throw new BadRequestException('O tipo da unidade deve ser mantido.')
      const parent = access.org.find(item => item.id === input.parentId)
      const validParent = input.type === 'company' ? !input.parentId :
        parent?.active && parentTypes[input.type].includes(parent.type)
      if (!validParent) throw new BadRequestException('Selecione uma unidade superior ativa e compatível.')
      if (id && orgAncestors(input.parentId, access.org).some(item => item.id === id)) {
        throw new BadRequestException('A unidade não pode ficar subordinada a ela mesma.')
      }
      if (id) await db.query('UPDATE hammer_pilot.units SET name = $1, code = $2, parent_id = $3 WHERE id = $4',
        [input.name, input.code, input.parentId || null, id])
      else await db.query('INSERT INTO hammer_pilot.units (name, code, parent_id, id, type) VALUES ($1,$2,$3,$4,$5)',
        [input.name, input.code, input.parentId || null, randomUUID(), input.type])
      await audit(db, actor, 'organization', id ? 'Unidade atualizada' : 'Unidade cadastrada', input.name)
    })
  }

  async setUnitActive(actor: Actor, id: string, active: boolean) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('organization', 'deactivate'))
      const unit = access.org.find(item => item.id === id)
      if (!unit) throw new NotFoundException('Unidade não encontrada.')
      if (unit.type === 'project') throw new BadRequestException('A situação de projetos é tratada no módulo Projetos e Operações.')
      if (unit.active === active) return
      if (active && unit.parentId && !access.org.some(item => item.id === unit.parentId && item.active)) {
        throw new ConflictException('Reative a unidade superior primeiro.')
      }
      if (!active && (access.org.some(item => item.active && item.parentId === id) ||
        access.users.some(item => item.active && item.organizationId === id))) {
        throw new ConflictException('A unidade ainda possui contas ou unidades subordinadas ativas.')
      }
      await db.query('UPDATE hammer_pilot.units SET active = $1 WHERE id = $2', [active, id])
      await audit(db, actor, 'organization', active ? 'Unidade reativada' : 'Unidade desativada', unit.name)
    })
  }
}
