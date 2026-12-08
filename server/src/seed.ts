import 'reflect-metadata'
import { z } from 'zod'
import { adminProfileId } from '../../src/domain/authorization'
import { databasePool, transaction, validateProductionRuntime } from './database'
import { hashPassword } from './security'
import { audit, lockAccess } from './directory'
import { setting } from './settings'

/** E-mail padrão do administrador inicial fora de produção. Use HAMMER_ADMIN_EMAIL para informar o real. */
export const defaultAdminEmail = 'admin@hammer.local'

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
  if (setting('AUTH_MODE') === 'oidc') throw new Error('Prepare o primeiro administrador com senha antes de ativar o modo exclusivamente corporativo.')
  const passwordHash = await hashPassword(password)
  const pool = databasePool()
  try {
    await transaction(pool, async db => {
      await lockAccess(db)
      const { rows: [state] } = await db.query<{ database: string; users: boolean; units: boolean }>(`
        SELECT current_database() AS database, EXISTS (SELECT 1 FROM hammer_one.users) AS users,
          EXISTS (SELECT 1 FROM hammer_one.units) AS units
      `)
      if (state.database !== 'hammer_one_producao' || state.users || state.units) {
        throw new Error('O preparo inicial exige o banco de produção sem usuários ou estrutura organizacional.')
      }
      const adminId = 'hammer-initial-admin'
      await db.query(`
        INSERT INTO hammer_one.units (id, name, code, type, parent_id) VALUES
          ('hammer-company', 'Hammer Consult', 'HAMMER', 'company', NULL),
          ('hammer-admin-unit', 'Administração', 'ADM', 'department', 'hammer-company')
      `)
      await db.query(`
        INSERT INTO hammer_one.users (id, name, email, password_hash, unit_id)
        VALUES ($1, $2, $3, $4, 'hammer-admin-unit')
      `, [adminId, name.data, email.data, passwordHash])
      await db.query('INSERT INTO hammer_one.user_profiles (user_id, profile_id) VALUES ($1, $2)', [adminId, adminProfileId])
      await audit(db, { id: adminId }, 'users', 'Administração inicial cadastrada', name.data)
    })
  } finally { await pool.end() }
  console.log('Primeiro administrador de produção cadastrado.')
}

/**
 * Prepara um banco fora de produção com a empresa, a unidade administrativa e o primeiro administrador.
 * É idempotente: preserva o que já existe. Não cria contas, projetos nem tarefas de exemplo.
 */
async function main() {
  if (process.argv.includes('--production-admin')) return createProductionAdmin()
  if (URL.parse(process.env.HAMMER_DATABASE_URL ?? '')?.pathname === '/hammer_one_producao') {
    throw new Error('Use o preparo exclusivo do administrador de produção.')
  }
  const pool = databasePool()
  try {
    // Um banco que já tem administrador ativo (como a homologação) não precisa de preparo nem de senha inicial.
    const { rows: [state] } = await pool.query<{ database: string; ready: boolean }>(`
      SELECT current_database() AS database, EXISTS (
        SELECT 1 FROM hammer_one.users u JOIN hammer_one.user_profiles up ON up.user_id = u.id
        JOIN hammer_one.profiles p ON p.id = up.profile_id AND p.active
        WHERE u.active AND p.id = $1 AND (u.password_hash IS NOT NULL OR u.oidc_confirmed_at IS NOT NULL)
      ) AS ready
    `, [adminProfileId])
    if (state.database === 'hammer_one_producao') throw new Error('Este preparo requer um banco fora de produção.')
    if (state.ready) {
      console.log('Banco já preparado: há um administrador ativo. Entre com a conta existente.')
      return
    }
    const name = z.string().trim().min(2).max(120).safeParse(process.env.HAMMER_ADMIN_NAME ?? 'Administração Hammer')
    const email = z.email().safeParse((process.env.HAMMER_ADMIN_EMAIL ?? defaultAdminEmail).trim().toLowerCase())
    const password = setting('ADMIN_PASSWORD')
    if (!name.success || !email.success) throw new Error('Informe um nome e um e-mail válidos em HAMMER_ADMIN_NAME e HAMMER_ADMIN_EMAIL.')
    if (!validPassword(password)) throw new Error('Banco sem administrador: configure HAMMER_ADMIN_PASSWORD com uma senha inicial de 12 a 128 caracteres.')
    const passwordHash = await hashPassword(password)
    await transaction(pool, async db => {
      await lockAccess(db)
      for (const unit of [
        ['hammer-company', 'Hammer Consult', 'HAMMER', 'company', null],
        ['hammer-admin-unit', 'Administração', 'ADM', 'department', 'hammer-company'],
      ]) await db.query(`
        INSERT INTO hammer_one.units(id, name, code, type, parent_id) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO NOTHING
      `, unit)
      const created = await db.query(`
        WITH created AS (
          INSERT INTO hammer_one.users(id, name, email, password_hash, unit_id) VALUES ('hammer-initial-admin', $1, $2, $3, 'hammer-admin-unit')
          ON CONFLICT (id) DO NOTHING RETURNING id
        )
        INSERT INTO hammer_one.user_profiles (user_id, profile_id) SELECT id, $4 FROM created RETURNING user_id
      `, [name.data, email.data, passwordHash, adminProfileId])
      if (!created.rowCount) throw new Error('A conta hammer-initial-admin já existe, mas está inativa ou sem acesso. Revise o cadastro no banco antes de continuar.')
      await audit(db, { id: 'hammer-initial-admin' }, 'users', 'Administração inicial cadastrada', name.data)
    })
    console.log(`Administrador inicial cadastrado: ${email.data}.`)
  } finally { await pool.end() }
}

void main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao preparar o banco.'); process.exitCode = 1 })
