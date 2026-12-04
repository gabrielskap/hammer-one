import { databasePool, migrate } from './database'

async function main() {
  const pool = databasePool()
  try { await migrate(pool) } finally { await pool.end() }
  console.log('Migração do piloto aplicada.')
}

void main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha na migração.'); process.exitCode = 1 })
