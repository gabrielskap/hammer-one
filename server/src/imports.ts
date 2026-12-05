import { BadRequestException, Injectable } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { importLimits, importResult, type ImportBatchInput, type ImportValues, type PersistedImportBatch } from '../../src/domain/imports'
import { parentTypes } from '../../src/domain/model'
import { Database } from './database'
import { audit, requireAccess, requireArea, writeWithAccess, type DirectoryAccess } from './directory'
import type { Actor } from './security'

export async function readImports(db: PoolClient, access: DirectoryAccess) {
  if (!access.settings.enabledAreas.includes('importacoes') || !access.can('importacoes', 'read')) {
    return { importHistory: [], serviceCatalog: [] }
  }
  const { rows } = await db.query<Omit<PersistedImportBatch, 'createdAt'> & { createdAt: Date }>(`
    SELECT b.id, b.source_label AS "sourceLabel", u.name AS "actorName", b.created_at AS "createdAt",
      jsonb_build_object('valid', b.imported, 'duplicate', b.duplicate, 'invalid', b.invalid) AS summary
    FROM hammer_pilot.import_batches b JOIN hammer_pilot.users u ON u.id=b.actor_id ORDER BY b.created_at DESC, b.id LIMIT 50
  `)
  const { rows: serviceCatalog } = await db.query<ImportValues>('SELECT code, name, description FROM hammer_pilot.service_catalog ORDER BY code')
  return { importHistory: rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })), serviceCatalog }
}

@Injectable()
export class ImportsService {
  constructor(private readonly database: Database) {}

  execute(actor: Actor, input: ImportBatchInput) {
    return writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireArea(access, 'importacoes')
      requireAccess(access.can('importacoes', 'create') && access.can('importacoes', 'execute'))
      const isUnit = input.destination === 'units'
      if (isUnit) {
        requireAccess(access.can('organization', 'read') && access.can('organization', 'create'))
        const parent = access.org.find(unit => unit.id === input.parentId)
        if (!parent?.active || !parentTypes[input.unitType].includes(parent.type)) throw new BadRequestException('Selecione uma unidade superior ativa e compatível.')
      }
      const known = isUnit ? access.org.map(unit => unit.code) :
        (await db.query<{ code: string }>('SELECT code FROM hammer_pilot.service_catalog')).rows.map(row => row.code)
      const result = importResult(input.rows, known, importLimits[input.destination])
      const id = randomUUID()
      const label = `Arquivo ${input.format.toUpperCase()} · ${isUnit ? 'Unidades' : 'Catálogo de serviços'}`
      const { valid, duplicate, invalid } = result.summary
      await db.query(`
        INSERT INTO hammer_pilot.import_batches (id,destination,source_label,actor_id,unit_id,imported,duplicate,invalid)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      `, [id, input.destination, label, actor.id, access.user.organizationId, valid, duplicate, invalid])
      if (result.accepted.length) {
        const lines = result.accepted.map(item => item.line)
        const codes = result.accepted.map(item => item.values.code)
        const names = result.accepted.map(item => item.values.name)
        const descriptions = result.accepted.map(item => item.values.description)
        if (isUnit) {
          const ids = lines.map(() => randomUUID())
          await db.query(`
            INSERT INTO hammer_pilot.units (id,code,name,type,parent_id)
            SELECT id,code,name,$4,$5 FROM unnest($1::text[],$2::text[],$3::text[]) AS i(id,code,name)
          `, [ids, codes, names, input.unitType, input.parentId])
          await db.query(`
            INSERT INTO hammer_pilot.import_entries (batch_id,row_number,unit_id,description)
            SELECT $1,line,unit_id,description FROM unnest($2::int[],$3::text[],$4::text[]) AS i(line,unit_id,description)
          `, [id, lines, ids, descriptions])
        } else {
          await db.query(`
            INSERT INTO hammer_pilot.service_catalog (code,name,description)
            SELECT code,name,description FROM unnest($1::text[],$2::text[],$3::text[]) AS i(code,name,description)
          `, [codes, names, descriptions])
          await db.query(`
            INSERT INTO hammer_pilot.import_entries (batch_id,row_number,service_code,description)
            SELECT $1,line,code,description FROM unnest($2::int[],$3::text[],$4::text[]) AS i(line,code,description)
          `, [id, lines, codes, descriptions])
        }
      }
      await audit(db, actor, 'imports', 'Importação registrada', `${label} · ${valid} registros importados`, { importId: id })
      return result.summary
    })
  }
}
