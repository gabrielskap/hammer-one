import { Injectable, OnModuleDestroy } from '@nestjs/common'
import { Pool, type PoolClient } from 'pg'
import { readFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { resolve } from 'node:path'
import { setting } from './settings'

export function databasePool() {
  const configured = process.env.HAMMER_DATABASE_URL?.trim()
  const url = configured ? URL.parse(configured) : null
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol)) throw new Error('Configure HAMMER_DATABASE_URL para o PostgreSQL.')
  const passwordFile = process.env.HAMMER_DATABASE_PASSWORD_FILE?.trim()
  if (passwordFile && !url.password) {
    url.password = readFileSync(passwordFile, 'utf8').trimEnd()
    if (!url.password) throw new Error('O arquivo de senha do PostgreSQL está vazio.')
  }
  return new Pool({ connectionString: url.href, max: 8, connectionTimeoutMillis: 5000, statement_timeout: 8000 })
}

export function validateProductionRuntime(required = process.argv.includes('--production')) {
  const configured = process.env.HAMMER_DATABASE_URL?.trim()
  const url = configured ? URL.parse(configured) : null
  const database = url && decodeURI(url.pathname)
  const production = required || database === '/hammer_one_producao'
  if (!production) return
  if (!url || database !== '/hammer_one_producao') throw new Error('A API de produção exige o banco hammer_one_producao.')
  if (['host', 'port', 'database', 'dbname'].some(key => url.searchParams.has(key))) {
    throw new Error('Informe o destino de produção diretamente na URL do PostgreSQL.')
  }
  const modes = url.searchParams.getAll('sslmode')
  const tls = modes.length === 1 && modes[0] === 'verify-full' && process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0'
  const tunnel = process.env.HAMMER_PRODUCTION_TUNNEL === '1' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const vpn = process.env.HAMMER_PRODUCTION_VPN === '1' && isIP(url.hostname) === 4 &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(url.hostname)
  if (!tls && !tunnel && !vpn) throw new Error('Configure TLS verificado ou uma rota privada para o PostgreSQL de produção.')
  if (setting('COOKIE_SECURE') !== '1') throw new Error('A API de produção exige cookies seguros e acesso por HTTPS.')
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

/** Ordena os arquivos `NNN-nome.sql` e exige versões contínuas a partir de 1, sem repetição. */
export function migrationFiles(names: string[]) {
  const files = names.flatMap(name => {
    const match = /^(\d{3})-[a-z0-9-]+\.sql$/.exec(name)
    return match ? [{ version: Number(match[1]), name }] : []
  }).sort((a, b) => a.version - b.version)
  files.forEach((file, index) => {
    if (file.version !== index + 1) throw new Error(`Sequência de migrações inválida em ${file.name}.`)
  })
  return files
}

export async function migrate(pool: Pool) {
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(24507001)')
    // Bancos criados na fase piloto usavam o schema hammer_pilot. A renomeação preserva tabelas, dados, gatilhos e permissões.
    await client.query(`
      DO $rename$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'hammer_pilot')
          AND NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'hammer_one') THEN
          ALTER SCHEMA hammer_pilot RENAME TO hammer_one;
        END IF;
      END $rename$
    `)
    await client.query('CREATE SCHEMA IF NOT EXISTS hammer_one')
    await client.query('CREATE TABLE IF NOT EXISTS hammer_one.migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
    const directory = resolve(__dirname, '../../../migrations')
    for (const { version, name } of migrationFiles(await readdir(directory))) {
      if ((await client.query('SELECT 1 FROM hammer_one.migrations WHERE version = $1', [version])).rowCount) continue
      await client.query(await readFile(resolve(directory, name), 'utf8'))
      await client.query('INSERT INTO hammer_one.migrations (version) VALUES ($1)', [version])
    }
  })
}
