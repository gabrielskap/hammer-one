import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { PoolClient } from 'pg'
import { attachmentMaxBytes, type AttachmentList, type AttachmentUpload } from '../../src/domain/attachments'
import { bookArea, bookDefinition, bookResource, type BookId } from '../../src/domain/books'
import { projectTarget } from '../../src/domain/projects'
import { workRecordTarget } from '../../src/domain/work-records'
import { Database, transaction } from './database'
import { audit, authorize, readDirectory, requireAccess, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import type { Actor } from './security'

export function storageDir() {
  return resolve(process.env.HAMMER_STORAGE_DIR?.trim() || resolve(__dirname, '../../../storage'))
}

/** Os anexos herdam o acesso do registro: consultar exige leitura do registro; anexar ou remover exige edição. */
async function recordAccess(db: PoolClient, access: DirectoryAccess, recordId: string) {
  const { rows: [row] } = await db.query<{ book: BookId; projectId: string; ownerId: string; scopeUnitId: string; title: string; status: string }>(`
    SELECT book, COALESCE(project_id, '') AS "projectId", owner_id AS "ownerId", unit_id AS "scopeUnitId", title, status
    FROM hammer_pilot.work_records WHERE id = $1 AND archived_at IS NULL
  `, [recordId])
  if (!row) {
    requireAccess(access.admin)
    throw new NotFoundException('Registro não encontrado.')
  }
  const area = bookArea(row.book)
  const resource = bookResource(row.book)
  const scope = { org: access.org, users: access.users, projectPlans: [] }
  const target = workRecordTarget(scope, row)
  const areaOk = access.settings.enabledAreas.includes(area) && access.can(area, 'read', row.projectId ? projectTarget(scope, row.projectId) : target)
  const canUpdate = areaOk && access.can(resource, 'read', target) && access.can(resource, 'update', target)
  const unpublished = bookDefinition(row.book).publication && row.status !== 'tracking'
  const canRead = areaOk && access.can(resource, 'read', target) && (!unpublished || canUpdate)
  return { row, canRead, canUpdate }
}

@Injectable()
export class AttachmentsService {
  constructor(private readonly database: Database) {}

  async list(actor: Actor, recordId: string): Promise<AttachmentList> {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      const record = await recordAccess(db, access, recordId)
      requireAccess(record.canRead)
      const { rows } = await db.query<{ id: string; fileName: string; contentType: string; sizeBytes: number; uploadedAt: Date; uploadedBy: string }>(`
        SELECT a.id, a.file_name AS "fileName", a.content_type AS "contentType", a.size_bytes AS "sizeBytes", a.uploaded_at AS "uploadedAt",
          u.name AS "uploadedBy"
        FROM hammer_pilot.attachments a JOIN hammer_pilot.users u ON u.id = a.uploaded_by
        WHERE a.record_id = $1 AND a.archived_at IS NULL ORDER BY a.uploaded_at DESC
      `, [recordId])
      return { attachments: rows.map(row => ({ ...row, uploadedAt: row.uploadedAt.toISOString() })), canUpload: record.canUpdate }
    }, true)
  }

  async upload(actor: Actor, recordId: string, file: AttachmentUpload) {
    const content = Buffer.from(file.data, 'base64')
    if (!content.length || content.length > attachmentMaxBytes) throw new BadRequestException('Envie um arquivo de até 1 MB.')
    const id = randomUUID()
    const directory = storageDir()
    const path = resolve(directory, id)
    await mkdir(directory, { recursive: true })
    await writeFile(`${path}.partial`, content, { mode: 0o600 })
    try {
      await writeWithAccess(this.database.pool, actor, async (db, access) => {
        const record = await recordAccess(db, access, recordId)
        requireAccess(record.canUpdate)
        const sha256 = createHash('sha256').update(content).digest('hex')
        await db.query(`
          INSERT INTO hammer_pilot.attachments (id, record_id, file_name, content_type, size_bytes, sha256, uploaded_by)
          VALUES ($1,$2,$3,$4,$5,$6,$7)
        `, [id, recordId, file.fileName, file.contentType, content.length, sha256, actor.id])
        await audit(db, actor, 'records', 'Anexo incluído', `${record.row.title} · ${file.fileName}`, { recordId })
        await rename(`${path}.partial`, path)
      })
    } catch (error) {
      await rm(`${path}.partial`, { force: true })
      throw error
    }
  }

  async download(actor: Actor, attachmentId: string) {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      const { rows: [file] } = await db.query<{ recordId: string; fileName: string; contentType: string; sha256: string }>(`
        SELECT record_id AS "recordId", file_name AS "fileName", content_type AS "contentType", sha256
        FROM hammer_pilot.attachments WHERE id = $1 AND archived_at IS NULL
      `, [attachmentId])
      if (!file) throw new NotFoundException('Anexo não encontrado.')
      requireAccess((await recordAccess(db, access, file.recordId)).canRead)
      const content = await readFile(resolve(storageDir(), attachmentId))
      if (createHash('sha256').update(content).digest('hex') !== file.sha256) throw new Error('Arquivo de anexo corrompido no armazenamento.')
      return { ...file, content }
    }, true)
  }

  async archive(actor: Actor, attachmentId: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const { rows: [file] } = await db.query<{ recordId: string; fileName: string }>(`
        SELECT record_id AS "recordId", file_name AS "fileName" FROM hammer_pilot.attachments WHERE id = $1 AND archived_at IS NULL FOR UPDATE
      `, [attachmentId])
      if (!file) throw new NotFoundException('Anexo não encontrado.')
      const record = await recordAccess(db, access, file.recordId)
      requireAccess(record.canUpdate)
      await db.query('UPDATE hammer_pilot.attachments SET archived_at = now() WHERE id = $1', [attachmentId])
      await audit(db, actor, 'records', 'Anexo removido', `${record.row.title} · ${file.fileName}`, { recordId: file.recordId })
    })
  }
}
