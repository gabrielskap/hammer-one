// Dados de exemplo usados somente pela suíte de integração. O aplicativo e o `seed` não carregam estes registros.
import { hash } from '@node-rs/argon2'
import pg from 'pg'

export const viewerEmail = 'consulta@teste.hammer.example'

/** Acrescenta unidades, uma conta de consulta, projetos e tarefas de exemplo ao banco descartável do teste. Idempotente. */
export async function seedExamples(databaseUrl, viewerPassword) {
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    await client.query('BEGIN')
    for (const unit of [
      ['test-ops', 'Operações', 'OPS-T', 'department', 'hammer-company'],
      ['test-team', 'Equipe Atlas', 'ATLAS-T', 'team', 'test-ops'],
      ['test-horizonte', 'Projeto Horizonte', 'HZT-T', 'project', 'test-team'],
      ['test-project-admin', 'Projeto interno da Administração', 'INT-T', 'project', 'hammer-admin-unit'],
    ]) await client.query(`
      INSERT INTO hammer_one.units(id, name, code, type, parent_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING
    `, unit)
    const viewerHash = await hash(viewerPassword, { memoryCost: 19456, timeCost: 2, parallelism: 1 })
    await client.query(`
      WITH created AS (
        INSERT INTO hammer_one.users(id, name, email, password_hash, unit_id) VALUES ('test-viewer', 'Nina Costa', $1, $2, 'test-ops')
        ON CONFLICT (id) DO NOTHING RETURNING id
      )
      INSERT INTO hammer_one.user_profiles (user_id, profile_id) SELECT id, 'viewer' FROM created
    `, [viewerEmail, viewerHash])
    await client.query(`
      INSERT INTO hammer_one.projects(project_id, owner_id, description)
      VALUES ('test-horizonte', 'hammer-initial-admin', 'Projeto de teste para validar entregas e responsabilidades.'),
        ('test-project-admin', 'hammer-initial-admin', 'Projeto de teste restrito à Administração.')
      ON CONFLICT (project_id) DO NOTHING
    `)
    await client.query(`
      INSERT INTO hammer_one.tasks(id, project_id, title, assignee_id, status)
      VALUES ('test-task-example', 'test-horizonte', 'Revisar a lista de entregas', 'test-viewer', 'todo'),
        ('test-task-private', 'test-project-admin', 'Conferir o cronograma interno', 'hammer-initial-admin', 'todo')
      ON CONFLICT (id) DO NOTHING
    `)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    await client.end()
  }
}
