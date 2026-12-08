import { Injectable } from '@nestjs/common'
import type { AuditQuery } from '../../src/domain/audit'
import type { Activity } from '../../src/domain/model'
import { Database, transaction } from './database'
import { authorize, readDirectory, requireAccess, requireSession } from './directory'
import type { Actor } from './security'

const exportLimit = 10000

@Injectable()
export class AuditService {
  constructor(private readonly database: Database) {}

  /** Página de eventos, do mais recente ao mais antigo. `next` é o cursor para a página seguinte. */
  async list(actor: Actor, query: AuditQuery) {
    const events = await this.read(actor, query, query.limit + 1)
    const page = events.slice(0, query.limit)
    return { events: page, next: events.length > query.limit ? page.at(-1)?.id : undefined }
  }

  async exportCsv(actor: Actor, query: AuditQuery) {
    const events = await this.read(actor, { ...query, before: undefined }, exportLimit)
    const cell = (value: string) => `"${value.replaceAll('"', '""')}"`
    const lines = events.map(event => [event.at, event.category, event.title, event.detail].map(cell).join(';'))
    return ['﻿data;categoria;operação;detalhe', ...lines].join('\r\n')
  }

  private read(actor: Actor, query: AuditQuery, limit: number) {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireAccess(access.can('audit', 'read'))
      const zone = access.settings.timeZone
      const { rows } = await db.query<Omit<Activity, 'at'> & { at: Date }>(`
        SELECT e.id::text, e.title, e.detail || ' · ' || u.name AS detail, e.category, e.at
        FROM hammer_pilot.audit_events e JOIN hammer_pilot.users u ON e.actor_id = u.id
        WHERE ($1::text IS NULL OR e.category = $1)
          AND ($2::date IS NULL OR e.at >= ($2::date::timestamp AT TIME ZONE $5))
          AND ($3::date IS NULL OR e.at < (($3::date + 1)::timestamp AT TIME ZONE $5))
          AND ($4::bigint IS NULL OR e.id < $4)
        ORDER BY e.id DESC LIMIT $6
      `, [query.category ?? null, query.from ?? null, query.to ?? null, query.before ?? null, zone, limit])
      return rows.map(event => ({ ...event, at: event.at.toISOString() }))
    }, true)
  }
}
