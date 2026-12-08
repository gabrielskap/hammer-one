import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import nodemailer, { type Transporter } from 'nodemailer'
import type { PoolClient } from 'pg'
import { Database, transaction } from './database'

const maxAttempts = 5
const log = new Logger('Outbox')

/** Enfileira um e-mail na mesma transação da operação que o originou: só sai se a operação for gravada. */
export async function enqueueMail(db: PoolClient, message: { to: string; subject: string; text: string }) {
  await db.query('INSERT INTO hammer_pilot.outbox (recipient, subject, body) VALUES ($1, $2, $3)',
    [message.to, message.subject.slice(0, 200), message.text])
}

/** Envia a fila por SMTP (HAMMER_SMTP_URL, ex.: smtps://usuario:senha@smtp.exemplo.com). Sem SMTP, a fila só acumula. */
@Injectable()
export class OutboxWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout
  private transport?: Transporter
  private running = false

  constructor(private readonly database: Database) {}

  onModuleInit() {
    const url = process.env.HAMMER_SMTP_URL?.trim()
    if (!url) {
      log.log('HAMMER_SMTP_URL ausente: e-mails ficam na fila sem envio.')
      return
    }
    this.transport = nodemailer.createTransport(url)
    this.timer = setInterval(() => void this.flush(), 30_000)
    this.timer.unref()
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer)
  }

  async flush() {
    const transport = this.transport
    if (!transport || this.running) return
    this.running = true
    try {
      await transaction(this.database.pool, async db => {
        const { rows } = await db.query<{ id: string; recipient: string; subject: string; body: string }>(`
          SELECT id::text, recipient, subject, body FROM hammer_pilot.outbox
          WHERE sent_at IS NULL AND attempts < $1 ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED
        `, [maxAttempts])
        const from = process.env.HAMMER_SMTP_FROM?.trim() || 'Hammer One <nao-responda@localhost>'
        for (const row of rows) {
          try {
            await transport.sendMail({ from, to: row.recipient, subject: row.subject, text: row.body })
            await db.query('UPDATE hammer_pilot.outbox SET sent_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1', [row.id])
          } catch (error) {
            const message = error instanceof Error ? error.message.slice(0, 300) : 'Falha no envio.'
            await db.query('UPDATE hammer_pilot.outbox SET attempts = attempts + 1, last_error = $2 WHERE id = $1', [row.id, message])
          }
        }
      })
    } catch (error) {
      log.warn(`Falha ao processar a fila de e-mails: ${error instanceof Error ? error.message : 'erro desconhecido'}`)
    } finally {
      this.running = false
    }
  }
}
