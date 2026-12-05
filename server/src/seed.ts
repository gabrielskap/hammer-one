import 'reflect-metadata'
import { z } from 'zod'
import { pilotAdminId } from '../../src/domain/pilot'
import { databasePool, transaction, validateProductionRuntime } from './database'
import { hashPassword } from './security'
import { audit, lockAccess } from './directory'

export const adminEmail = 'admin@piloto.hammer.example'
export const viewerEmail = 'consulta@piloto.hammer.example'

function validPassword(value: string | undefined): value is string {
  return Boolean(value && value.length >= 12 && value.length <= 128)
}

async function createProductionAdmin() {
  validateProductionRuntime(true)
  const name = z.string().trim().min(2).max(120).safeParse(process.env.HAMMER_PRODUCTION_ADMIN_NAME)
  const email = z.email().safeParse(process.env.HAMMER_PRODUCTION_ADMIN_EMAIL?.trim().toLowerCase())
  const password = process.env.HAMMER_PRODUCTION_ADMIN_PASSWORD
  if (!name.success || !email.success || email.data.endsWith('.example') || !validPassword(password)) {
    throw new Error('Informe o nome, o e-mail corporativo e uma senha inicial de 12 a 128 caracteres do administrador.')
  }
  if (process.env.HAMMER_PILOT_AUTH_MODE === 'oidc') throw new Error('Prepare o primeiro administrador com senha antes de ativar o modo exclusivamente corporativo.')
  const passwordHash = await hashPassword(password)
  const pool = databasePool()
  try {
    await transaction(pool, async db => {
      await lockAccess(db)
      const { rows: [state] } = await db.query<{ database: string; users: boolean; units: boolean }>(`
        SELECT current_database() AS database, EXISTS (SELECT 1 FROM hammer_pilot.users) AS users,
          EXISTS (SELECT 1 FROM hammer_pilot.units) AS units
      `)
      if (state.database !== 'hammer_one_producao' || state.users || state.units) {
        throw new Error('O preparo inicial exige o banco de produção sem usuários ou estrutura organizacional.')
      }
      const adminId = 'hammer-initial-admin'
      await db.query(`
        INSERT INTO hammer_pilot.units (id, name, code, type, parent_id) VALUES
          ('hammer-company', 'Hammer Consult', 'HAMMER', 'company', NULL),
          ('hammer-admin-unit', 'Administração', 'ADM', 'department', 'hammer-company')
      `)
      await db.query(`
        INSERT INTO hammer_pilot.users (id, name, email, password_hash, unit_id)
        VALUES ($1, $2, $3, $4, 'hammer-admin-unit')
      `, [adminId, name.data, email.data, passwordHash])
      await db.query('INSERT INTO hammer_pilot.user_profiles (user_id, profile_id) VALUES ($1, $2)', [adminId, pilotAdminId])
      await audit(db, { id: adminId }, 'users', 'Administração inicial cadastrada', name.data)
    })
  } finally { await pool.end() }
  console.log('Primeiro administrador de produção cadastrado.')
}

async function main() {
  if (process.argv.includes('--production-admin')) return createProductionAdmin()
  if (URL.parse(process.env.HAMMER_DATABASE_URL ?? '')?.pathname === '/hammer_one_producao') {
    throw new Error('Use o preparo exclusivo do administrador de produção.')
  }
  const adminOnly = process.argv.includes('--admin-only')
  const adminPassword = process.env.HAMMER_PILOT_ADMIN_PASSWORD
  const viewerPassword = process.env.HAMMER_PILOT_VIEWER_PASSWORD
  if (!validPassword(adminPassword) || (!adminOnly && (!validPassword(viewerPassword) || adminPassword === viewerPassword))) {
    throw new Error(adminOnly ? 'Configure uma senha inicial de 12 a 128 caracteres para o administrador.' :
      'Configure senhas fictícias diferentes, de 12 a 128 caracteres, para as duas contas do piloto.')
  }
  const [adminHash, viewerHash] = await Promise.all([
    hashPassword(adminPassword),
    !adminOnly && viewerPassword ? hashPassword(viewerPassword) : undefined,
  ])
  const pool = databasePool()
  try {
    await transaction(pool, async db => {
      if ((await db.query('SELECT current_database() AS database')).rows[0].database === 'hammer_one_producao') {
        throw new Error('O preparo de homologação requer um banco fora de produção.')
      }
      await lockAccess(db)
      const organization = [
        ['pilot-company', adminOnly ? 'Hammer Consult' : 'Hammer · Piloto', 'PILOTO', 'company', null],
        ['pilot-admin-unit', adminOnly ? 'Administração' : 'Administração · Piloto', 'ADM-PIL', 'department', 'pilot-company'],
      ]
      const examples = [
        ['pilot-ops', 'Operações · Piloto', 'OPS-PIL', 'department', 'pilot-company'],
        ['pilot-team', 'Equipe Atlas · Piloto', 'ATLAS-PIL', 'team', 'pilot-ops'],
        ['pilot-horizonte', 'Projeto Horizonte · Piloto', 'HZT-PIL', 'project', 'pilot-team'],
        ['pilot-project-admin', 'Projeto interno da Administração', 'INT-PIL', 'project', 'pilot-admin-unit'],
      ]
      for (const unit of adminOnly ? organization : [...organization, ...examples]) await db.query(`
        INSERT INTO hammer_pilot.units(id, name, code, type, parent_id) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO NOTHING
      `, unit)
      const accounts = [['pilot-admin', adminOnly ? 'Administração Hammer' : 'Lucas Almeida', adminEmail, adminHash, 'admin', 'pilot-admin-unit']]
      if (viewerHash) accounts.push(['pilot-viewer', 'Nina Costa', viewerEmail, viewerHash, 'viewer', 'pilot-ops'])
      for (const account of accounts) await db.query(`
        WITH created AS (
          INSERT INTO hammer_pilot.users(id, name, email, password_hash, unit_id) VALUES ($1, $2, $3, $4, $6)
          ON CONFLICT (id) DO NOTHING RETURNING id
        )
        INSERT INTO hammer_pilot.user_profiles (user_id, profile_id) SELECT id, $5 FROM created
      `, account)

      if (adminOnly) {
        const ready = await db.query(`
          SELECT 1 FROM hammer_pilot.users u JOIN hammer_pilot.units n ON n.id = u.unit_id AND n.active
          JOIN hammer_pilot.user_profiles up ON up.user_id = u.id
          JOIN hammer_pilot.profiles p ON p.id = up.profile_id AND p.active
          WHERE u.id = 'pilot-admin' AND u.email = $1 AND u.active AND u.password_hash IS NOT NULL AND p.id = 'admin'
        `, [adminEmail])
        if (!ready.rowCount) throw new Error('O administrador inicial existente está sem acesso por senha. Revise o cadastro antes de continuar.')
        return
      }

      await db.query(`
        INSERT INTO hammer_pilot.projects(project_id, owner_id, description)
        VALUES ('pilot-horizonte', 'pilot-admin', 'Projeto fictício para validar entregas e responsabilidades.'),
          ('pilot-project-admin', 'pilot-admin', 'Projeto de exemplo restrito à Administração.')
        ON CONFLICT (project_id) DO NOTHING
      `)
      await db.query(`
        INSERT INTO hammer_pilot.tasks(id, project_id, title, assignee_id, status)
        VALUES ('pilot-task-example', 'pilot-horizonte', 'Revisar a lista de entregas', 'pilot-viewer', 'todo'),
          ('pilot-task-private', 'pilot-project-admin', 'Conferir o cronograma interno', 'pilot-admin', 'todo')
        ON CONFLICT (id) DO NOTHING
      `)
    })
  } finally { await pool.end() }
  console.log(adminOnly ? `Administrador inicial disponível em ${adminEmail}.` :
    `Contas do piloto disponíveis: ${adminEmail} e ${viewerEmail}.`)
}

void main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao preparar a demonstração.'); process.exitCode = 1 })
