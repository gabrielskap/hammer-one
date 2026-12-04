import 'reflect-metadata'
import { databasePool, transaction } from './database'
import { hashPassword } from './security'
import { lockAccess } from './directory'

export const adminEmail = 'admin@piloto.hammer.example'
export const viewerEmail = 'consulta@piloto.hammer.example'

async function main() {
  const adminPassword = process.env.HAMMER_PILOT_ADMIN_PASSWORD
  const viewerPassword = process.env.HAMMER_PILOT_VIEWER_PASSWORD
  if (!adminPassword || !viewerPassword || adminPassword.length < 12 || viewerPassword.length < 12 ||
      adminPassword.length > 128 || viewerPassword.length > 128 || adminPassword === viewerPassword) {
    throw new Error('Configure senhas fictícias diferentes, de 12 a 128 caracteres, para as duas contas do piloto.')
  }
  const [adminHash, viewerHash] = await Promise.all([hashPassword(adminPassword), hashPassword(viewerPassword)])
  const pool = databasePool()
  try {
    await transaction(pool, async db => {
      await lockAccess(db)
      const units = [
        ['pilot-company', 'Hammer · Piloto', 'PILOTO', 'company', null],
        ['pilot-ops', 'Operações · Piloto', 'OPS-PIL', 'department', 'pilot-company'],
        ['pilot-admin-unit', 'Administração · Piloto', 'ADM-PIL', 'department', 'pilot-company'],
        ['pilot-team', 'Equipe Atlas · Piloto', 'ATLAS-PIL', 'team', 'pilot-ops'],
        ['pilot-horizonte', 'Projeto Horizonte · Piloto', 'HZT-PIL', 'project', 'pilot-team'],
        ['pilot-project-admin', 'Projeto interno da Administração', 'INT-PIL', 'project', 'pilot-admin-unit'],
      ]
      for (const unit of units) await db.query(`
        INSERT INTO hammer_pilot.units(id, name, code, type, parent_id) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO NOTHING
      `, unit)
      for (const account of [
        ['pilot-admin', 'Lucas Almeida', adminEmail, adminHash, 'admin', 'pilot-admin-unit'],
        ['pilot-viewer', 'Nina Costa', viewerEmail, viewerHash, 'viewer', 'pilot-ops'],
      ]) await db.query(`
        WITH created AS (
          INSERT INTO hammer_pilot.users(id, name, email, password_hash, unit_id) VALUES ($1, $2, $3, $4, $6)
          ON CONFLICT (id) DO NOTHING RETURNING id
        )
        INSERT INTO hammer_pilot.user_profiles (user_id, profile_id) SELECT id, $5 FROM created
      `, account)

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
  console.log(`Contas do piloto disponíveis: ${adminEmail} e ${viewerEmail}.`)
}

void main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao preparar a demonstração.'); process.exitCode = 1 })
