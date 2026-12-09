import { Injectable } from '@nestjs/common'
import { auditActionLabels, auditActionRules, auditExportLimit, auditModules, auditSearchTerms, formatAuditDescription, formatAuditValue, type AuditQuery } from '../../src/domain/audit'
import { toCsv } from '../../src/domain/csv'
import type { Activity } from '../../src/domain/model'
import { Database, transaction } from './database'
import { authorize, readDirectory, requireAccess, requireSession } from './directory'
import type { Actor } from './security'

type AuditEvent = Omit<Activity, 'actor'> & { actorId: string }

@Injectable()
export class AuditService {
  constructor(private readonly database: Database) {}

  async list(actor: Actor, query: AuditQuery) {
    const { events, total, authors } = await this.read(actor, query, query.limit + 1, true)
    const page = events.slice(0, query.limit)
    return { events: page, total, authors, next: events.length > query.limit ? page.at(-1)?.id : undefined }
  }

  async exportData(actor: Actor, query: AuditQuery) {
    const { events } = await this.read(actor, { ...query, before: undefined }, auditExportLimit, false)
    return { events }
  }

  async exportCsv(actor: Actor, query: AuditQuery) {
    const { events } = await this.exportData(actor, query)
    return toCsv([
      ['data', 'categoria', 'operação', 'detalhe', 'Tipo de evento', 'ID do evento', 'ID do registro', 'Valor', 'Autor', 'Perfil', 'Origem', 'Alterações'],
      ...events.map(event => [
        event.at, event.category, event.title, formatAuditDescription(event.description ?? event.detail),
        auditActionLabels[event.action ?? 'other'], event.id, event.entityId ?? '',
        event.amount === undefined ? '' : formatAuditValue(event.amount), event.actor?.name ?? '', event.actor?.profile ?? '', 'API do Hammer One',
        event.changes?.map(change => change.field + ' · ' + change.before + ' → ' + change.after).join('\n') ?? '',
      ]),
    ])
  }

  private read(actor: Actor, query: AuditQuery, limit: number, includeAuthors: boolean) {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireAccess(access.can('audit', 'read'))
      const profiles = new Map(access.profiles.filter(profile => profile.active).map(profile => [profile.id, profile.name]))
      const knownAuthors = new Map(access.users.map(user => [user.id, {
        id: user.id,
        name: user.name,
        profile: user.profileIds.flatMap(id => profiles.get(id) ?? []).join(', ') || undefined,
      }]))
      const { rows: [result] } = await db.query<{ events: AuditEvent[]; total: number }>(String.raw`
        WITH entries AS (
          SELECT e.id AS sequence, e.id::text AS id, e.title, e.at, e.category, e.detail AS description,
            e.detail || ' · ' || u.name AS detail, u.id AS "actorId", ref.id AS "entityId",
            (e.metadata->'amount') AS amount, (e.metadata->'changes') AS changes,
            CASE WHEN e.category = 'imports' THEN 'import' WHEN e.category = 'approvals' THEN 'approve'
              WHEN e.category = 'requests' THEN 'create'
              ELSE COALESCE((
                SELECT rule->>'action' FROM jsonb_array_elements($11::jsonb) WITH ORDINALITY AS rules(rule, ordinal)
                WHERE normalized.title ~ (rule->>'pattern') ORDER BY ordinal LIMIT 1
              ), 'other') END AS action,
            translate(lower(concat_ws(' ', e.title, e.detail, u.name, ref.id, e.id, $12::jsonb->>e.category, e.metadata->>'amount',
              CASE WHEN jsonb_typeof(e.metadata->'amount') = 'number' THEN
                'R$ ' || to_char((e.metadata->>'amount')::numeric, 'FM999999999999990.00') END,
              replace(regexp_replace(e.detail, '\.(?=[0-9]{3}([.,]|[^0-9]|$))', '', 'g'), ',', '.'))),
              'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') AS searchable
          FROM hammer_one.audit_events e JOIN hammer_one.users u ON e.actor_id = u.id
          CROSS JOIN LATERAL (SELECT translate(lower(e.title), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') AS title) normalized
          CROSS JOIN LATERAL (SELECT COALESCE(e.metadata->>'entityId',
            CASE e.category WHEN 'people' THEN e.employee_id WHEN 'purchases' THEN e.purchase_id WHEN 'finance' THEN e.finance_title_id END,
            e.task_id, e.hours_id, e.record_id, e.request_id, e.import_id, e.contract_id, e.employee_id,
            e.purchase_id, e.finance_title_id, e.project_id) AS id) ref
          WHERE ($1::text[] IS NULL OR e.category = ANY($1))
            AND ($2::text IS NULL OR e.category = $2)
            AND ($3::date IS NULL OR e.at >= ($3::date::timestamp AT TIME ZONE $5))
            AND ($4::date IS NULL OR e.at < (($4::date + 1)::timestamp AT TIME ZONE $5))
            AND ($6::text IS NULL OR u.id = $6)
        ), filtered AS (
          SELECT * FROM entries
          WHERE ($7::text IS NULL OR action = $7)
            AND NOT EXISTS (SELECT 1 FROM unnest($8::text[]) AS terms(term) WHERE strpos(searchable, term) = 0)
        )
        SELECT (SELECT count(*)::int FROM filtered) AS total,
          ARRAY(SELECT jsonb_strip_nulls(to_jsonb(page) - 'sequence' - 'searchable') FROM (
            SELECT * FROM filtered WHERE ($9::bigint IS NULL OR sequence < $9)
            ORDER BY sequence DESC LIMIT $10
          ) AS page) AS events
      `, [
        query.categories?.length ? query.categories : null, query.category ?? null, query.from ?? null, query.to ?? null,
        access.settings.timeZone, query.author ?? null, query.action ?? null, auditSearchTerms(query.search ?? ''),
        query.before ?? null, limit, JSON.stringify(auditActionRules), JSON.stringify(auditModules),
      ])
      const authorIds = includeAuthors ?
        (await db.query<{ id: string }>('SELECT DISTINCT actor_id AS id FROM hammer_one.audit_events')).rows : []
      return {
        total: result.total,
        authors: authorIds.flatMap(({ id }) => knownAuthors.get(id) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
        events: result.events.map(({ actorId, ...event }): Activity => ({
          ...event, at: new Date(event.at).toISOString(), actor: knownAuthors.get(actorId),
        })),
      }
    }, true)
  }
}
