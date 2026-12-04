import { CanActivate, ExecutionContext, HttpException, Injectable, UnauthorizedException } from '@nestjs/common'
import { hash, verify } from '@node-rs/argon2'
import { createHash, randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import { Database, transaction } from './database'
import { lockAccess } from './directory'

export type Actor = { id: string; sessionHash: string }
export type PilotRequest = Request & { actor: Actor }
const cookieName = 'hammer_pilot'
const sessionTime = 8 * 60 * 60 * 1000
const cookieOptions = () => ({
  httpOnly: true, sameSite: 'strict' as const, secure: process.env.HAMMER_PILOT_COOKIE_SECURE === '1',
  path: '/api/pilot',
})
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const passwordOptions = { memoryCost: 19456, timeCost: 2, parallelism: 1 }
export const hashPassword = (password: string) => hash(password, passwordOptions)
const usableAccount = `
  u.active AND EXISTS (SELECT 1 FROM hammer_pilot.units n WHERE n.id = u.unit_id AND n.active)
  AND EXISTS (
    SELECT 1 FROM hammer_pilot.user_profiles up JOIN hammer_pilot.profiles p ON p.id = up.profile_id
    WHERE up.user_id = u.id AND p.active
  )
`

function tokenFrom(request: Request) {
  for (const item of (request.headers.cookie ?? '').split(';')) {
    const [name, value] = item.trim().split('=')
    if (name === cookieName && /^[A-Za-z0-9_-]{43}$/.test(value ?? '')) return value
  }
  return undefined
}

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword(randomBytes(24).toString('base64url'))
  private readonly attempts = new Map<string, { count: number; expires: number }>()

  constructor(private readonly database: Database) {}

  async login(email: string, password: string, request: Request, response: Response) {
    const client = request.ip ?? request.socket.remoteAddress ?? 'local'
    const now = Date.now()
    for (const [key, bucket] of this.attempts) if (bucket.expires <= now) this.attempts.delete(key)
    const bucket = this.attempts.get(client) ?? { count: 0, expires: now + 10 * 60 * 1000 }
    if (bucket.count >= 30) throw new HttpException('Limite de tentativas. Aguarde alguns minutos.', 429)
    bucket.count++
    this.attempts.set(client, bucket)

    const result = await this.database.pool.query<{ id: string; hash: string }>(
      `SELECT id, password_hash AS hash FROM hammer_pilot.users u WHERE lower(email) = $1 AND ${usableAccount}`, [email],
    )
    const account = result.rows[0]
    const authenticated = await verify(account?.hash ?? await this.dummyHash, password)
    if (!account || !authenticated) throw new UnauthorizedException('E-mail ou senha inválidos.')

    const token = randomBytes(32).toString('base64url')
    const previous = tokenFrom(request)
    await transaction(this.database.pool, async db => {
      await lockAccess(db)
      const current = await db.query(`
        SELECT 1 FROM hammer_pilot.users u WHERE id = $1 AND password_hash = $2 AND lower(email) = $3 AND ${usableAccount}
      `, [account.id, account.hash, email])
      if (!current.rowCount) throw new UnauthorizedException('E-mail ou senha inválidos.')
      await db.query('DELETE FROM hammer_pilot.sessions WHERE expires_at <= now()')
      if (previous) await db.query('DELETE FROM hammer_pilot.sessions WHERE token_hash = $1', [digest(previous)])
      await db.query('INSERT INTO hammer_pilot.sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
        [digest(token), account.id, new Date(Date.now() + sessionTime)])
    })
    response.cookie(cookieName, token, { ...cookieOptions(), maxAge: sessionTime })
  }

  async authenticate(request: Request): Promise<Actor> {
    const token = tokenFrom(request)
    if (!token) throw new UnauthorizedException('Entre para acessar o piloto.')
    const result = await this.database.pool.query<Actor>(`
      SELECT u.id, s.token_hash AS "sessionHash"
      FROM hammer_pilot.sessions s JOIN hammer_pilot.users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND ${usableAccount}
    `, [digest(token)])
    if (!result.rows[0]) throw new UnauthorizedException('Sua sessão expirou.')
    return result.rows[0]
  }

  async logout(request: Request, response: Response) {
    const token = tokenFrom(request)
    if (token) await this.database.pool.query('DELETE FROM hammer_pilot.sessions WHERE token_hash = $1', [digest(token)])
    response.clearCookie(cookieName, cookieOptions())
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<PilotRequest>()
    request.actor = await this.auth.authenticate(request)
    return true
  }
}
