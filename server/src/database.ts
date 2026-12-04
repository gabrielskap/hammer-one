import { Injectable, OnModuleDestroy } from '@nestjs/common'
import { Pool, type PoolClient } from 'pg'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export function databasePool() {
  const connectionString = process.env.HAMMER_DATABASE_URL?.trim()
  if (!connectionString) throw new Error('Configure HAMMER_DATABASE_URL para o banco do piloto.')
  return new Pool({ connectionString, max: 8, connectionTimeoutMillis: 5000, statement_timeout: 8000 })
}

export async function transaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>, readOnly = false) {
  const client = await pool.connect()
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

@Injectable()
export class Database implements OnModuleDestroy {
  readonly pool = databasePool()
  async onModuleDestroy() { await this.pool.end() }
}

export async function migrate(pool: Pool) {
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(24507001)')
    await client.query('CREATE SCHEMA IF NOT EXISTS hammer_pilot')
    await client.query('CREATE TABLE IF NOT EXISTS hammer_pilot.migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
    const migrations = ['001-pilot.sql', '002-access.sql', '003-corporate-login.sql', '004-project-hours.sql']
    for (const [index, name] of migrations.entries()) {
      const version = index + 1
      if ((await client.query('SELECT 1 FROM hammer_pilot.migrations WHERE version = $1', [version])).rowCount) continue
      const file = resolve(__dirname, '../../../migrations', name)
      await client.query(await readFile(file, 'utf8'))
      await client.query('INSERT INTO hammer_pilot.migrations (version) VALUES ($1)', [version])
    }
  })
}
