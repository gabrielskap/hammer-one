import { BadRequestException, CanActivate, ExecutionContext, ForbiddenException, HttpException, Injectable, type OnModuleInit, UnauthorizedException } from '@nestjs/common'
import { hash, verify } from '@node-rs/argon2'
import { createHash, randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import type { PoolClient } from 'pg'
import { AuthConfig, hasUsableAdmin } from './auth-config'
import { Database, transaction } from './database'
import { audit, lockAccess, requireSession } from './directory'
import { setting } from './settings'

export type Actor = { id: string; sessionHash: string }
export type AuthenticatedRequest = Request & { actor: Actor }
/** Cookie da sessão. Sessões abertas com o cookie antigo (hammer_pilot) precisam entrar de novo. */
const cookieName = 'hammer_session'
const sessionTime = 8 * 60 * 60 * 1000
const cookieOptions = (secure: boolean) => ({
  httpOnly: true, sameSite: 'strict' as const, secure,
  path: '/api',
})
export const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export const sessionSecret = () => randomBytes(32).toString('base64url')
const passwordOptions = { memoryCost: 19456, timeCost: 2, parallelism: 1 }
export const hashPassword = (password: string) => hash(password, passwordOptions)
export function loginAttemptLimit() {
  const limit = Number(setting('LOGIN_LIMIT') ?? '30')
  return Number.isInteger(limit) && limit > 0 ? limit : 30
}
const usableAccount = `
  u.active AND EXISTS (SELECT 1 FROM hammer_one.units n WHERE n.id = u.unit_id AND n.active)
  AND EXISTS (
    SELECT 1 FROM hammer_one.user_profiles up JOIN hammer_one.profiles p ON p.id = up.profile_id
    WHERE up.user_id = u.id AND p.active
  )
`

export function tokenFrom(request: Request, cookie = cookieName) {
  for (const item of (request.headers.cookie ?? '').split(';')) {
    const [name, value] = item.trim().split('=')
    if (name === cookie && /^[A-Za-z0-9_-]{43}$/.test(value ?? '')) return value
  }
  return undefined
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly dummyHash = hashPassword(randomBytes(24).toString('base64url'))

  constructor(private readonly database: Database, private readonly config: AuthConfig) {}

  async onModuleInit() {
    if (this.config.provider && !await hasUsableAdmin(this.database.pool, this.config)) {
      throw new Error('Confirme o login corporativo de um administrador no modo híbrido antes de desabilitar senhas locais.')
    }
  }

  /** Conta tentativas por cliente em janelas de 10 minutos, persistidas para valer entre reinícios e instâncias. */
  async limitAttempts(request: Request) {
    const client = request.ip ?? request.socket.remoteAddress ?? 'local'
    const { rows: [bucket] } = await this.database.pool.query<{ attempts: number }>(`
      WITH expired AS (DELETE FROM hammer_one.login_attempts WHERE window_ends < now() - interval '1 day' AND client <> $1)
      INSERT INTO hammer_one.login_attempts (client, attempts, window_ends) VALUES ($1, 1, now() + interval '10 minutes')
      ON CONFLICT (client) DO UPDATE SET
        attempts = CASE WHEN login_attempts.window_ends <= now() THEN 1 ELSE login_attempts.attempts + 1 END,
        window_ends = CASE WHEN login_attempts.window_ends <= now() THEN now() + interval '10 minutes' ELSE login_attempts.window_ends END
      RETURNING attempts
    `, [client])
    if (bucket.attempts > loginAttemptLimit()) throw new HttpException('Limite de tentativas. Aguarde alguns minutos.', 429)
  }

  async login(email: string, password: string, request: Request, response: Response) {
    if (!this.config.password) throw new ForbiddenException('O login deste ambiente é corporativo.')
    await this.limitAttempts(request)
    const result = await this.database.pool.query<{ id: string; hash: string }>(
      `SELECT id, password_hash AS hash FROM hammer_one.users u
        WHERE lower(email) = $1 AND u.password_hash IS NOT NULL AND ${usableAccount}`, [email],
    )
    const account = result.rows[0]
    const authenticated = await verify(account?.hash ?? await this.dummyHash, password)
    if (!account || !authenticated) throw new UnauthorizedException('E-mail ou senha inválidos.')

    await this.openSession(request, response, 'password', async db => {
      const current = await db.query(`
        SELECT 1 FROM hammer_one.users u WHERE id = $1 AND password_hash = $2 AND lower(email) = $3 AND ${usableAccount}
      `, [account.id, account.hash, email])
      if (!current.rowCount) throw new UnauthorizedException('E-mail ou senha inválidos.')
      return account.id
    })
  }

  async loginCorporate(subject: string, request: Request, response: Response) {
    const identityIssuer = this.config.options.issuer
    if (!identityIssuer) throw new ForbiddenException('Login corporativo indisponível.')
    await this.openSession(request, response, 'oidc', async db => {
      const current = await db.query<{ id: string }>(`
        SELECT id FROM hammer_one.users u WHERE oidc_issuer = $1 AND oidc_subject = $2 AND ${usableAccount}
      `, [identityIssuer, subject])
      const account = current.rows[0]
      if (!account) throw new UnauthorizedException('Acesso corporativo indisponível.')
      await db.query('UPDATE hammer_one.users SET oidc_confirmed_at = now() WHERE id = $1 AND oidc_confirmed_at IS NULL', [account.id])
      return account.id
    })
  }

  private async openSession(request: Request, response: Response, method: 'password' | 'oidc', account: (db: PoolClient) => Promise<string>) {
    const token = sessionSecret()
    const previous = tokenFrom(request)
    await transaction(this.database.pool, async db => {
      await lockAccess(db)
      const userId = await account(db)
      await db.query('DELETE FROM hammer_one.sessions WHERE expires_at <= now()')
      if (previous) await db.query('DELETE FROM hammer_one.sessions WHERE token_hash = $1', [digest(previous)])
      await db.query('INSERT INTO hammer_one.sessions (token_hash, user_id, expires_at, method) VALUES ($1, $2, $3, $4)',
        [digest(token), userId, new Date(Date.now() + sessionTime), method])
    })
    response.cookie(cookieName, token, { ...cookieOptions(this.config.secure), maxAge: sessionTime })
  }

  async authenticate(request: Request): Promise<Actor> {
    const token = tokenFrom(request)
    if (!token) throw new UnauthorizedException('Entre para acessar o Hammer One.')
    const result = await this.database.pool.query<Actor>(`
      SELECT u.id, s.token_hash AS "sessionHash"
      FROM hammer_one.sessions s JOIN hammer_one.users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND ${usableAccount}
        AND ((s.method = 'password' AND $2::boolean AND u.password_hash IS NOT NULL)
          OR (s.method = 'oidc' AND u.oidc_issuer = $3))
    `, [digest(token), this.config.password, this.config.options.issuer])
    if (!result.rows[0]) throw new UnauthorizedException('Sua sessão expirou.')
    return result.rows[0]
  }

  /**
   * Troca a própria senha local. Confere a senha atual (com o mesmo limite de tentativas do login), grava o novo hash,
   * encerra as demais sessões da conta e registra a alteração na auditoria. A sessão atual continua válida.
   */
  async changePassword(actor: Actor, currentPassword: string, newPassword: string, request: Request) {
    if (!this.config.password) throw new ForbiddenException('A senha deste ambiente é gerenciada pelo provedor corporativo.')
    await this.limitAttempts(request)
    const { rows: [account] } = await this.database.pool.query<{ hash: string | null; name: string }>(
      'SELECT password_hash AS hash, name FROM hammer_one.users WHERE id = $1', [actor.id],
    )
    if (!account?.hash) throw new BadRequestException('Esta conta entra pelo provedor corporativo. Altere a senha por lá.')
    if (!await verify(account.hash, currentPassword)) throw new BadRequestException('A senha atual não confere.')
    const passwordHash = await hashPassword(newPassword)
    await transaction(this.database.pool, async db => {
      await lockAccess(db)
      await requireSession(db, actor)
      const updated = await db.query('UPDATE hammer_one.users SET password_hash = $1 WHERE id = $2 AND password_hash = $3',
        [passwordHash, actor.id, account.hash])
      if (!updated.rowCount) throw new BadRequestException('A senha foi alterada em outra sessão. Entre novamente.')
      await db.query('DELETE FROM hammer_one.sessions WHERE user_id = $1 AND token_hash <> $2', [actor.id, actor.sessionHash])
      await audit(db, actor, 'users', 'Senha alterada pela própria conta', account.name)
    })
  }

  async logout(request: Request, response: Response) {
    const token = tokenFrom(request)
    if (token) await this.database.pool.query('DELETE FROM hammer_one.sessions WHERE token_hash = $1', [digest(token)])
    response.clearCookie(cookieName, cookieOptions(this.config.secure))
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    request.actor = await this.auth.authenticate(request)
    return true
  }
}
