import { Injectable } from '@nestjs/common'
import type { Pool, PoolClient } from 'pg'
import { pilotAdminId, type PilotAuthentication } from '../../src/domain/pilot'

export const corporateLoginPath = '/api/pilot/auth/corporate'
const loopbackHosts = new Set(['127.0.0.1', '[::1]', 'localhost'])

export function allowedProtocol(url: URL, allowLoopback: boolean) {
  return url.protocol === 'https:' || (allowLoopback && url.protocol === 'http:' && loopbackHosts.has(url.hostname))
}

function urlSetting(name: string, allowLoopback: boolean) {
  const value = process.env[name]?.trim()
  const url = value ? URL.parse(value) : null
  if (!url || !allowedProtocol(url, allowLoopback) || url.username || url.password || url.search || url.hash) {
    throw new Error(`Configure ${name} com um endereço HTTPS válido.`)
  }
  return url
}

function providerConfig() {
  const allowLoopback = process.env.HAMMER_PILOT_OIDC_ALLOW_LOOPBACK_HTTP === '1'
  const issuer = urlSetting('HAMMER_PILOT_OIDC_ISSUER', allowLoopback)
  const issuerId = process.env.HAMMER_PILOT_OIDC_ISSUER!.trim()
  const app = urlSetting('HAMMER_PILOT_PUBLIC_ORIGIN', allowLoopback)
  if (app.pathname !== '/') throw new Error('HAMMER_PILOT_PUBLIC_ORIGIN deve conter apenas a origem do aplicativo.')
  if (app.protocol === 'https:' && process.env.HAMMER_PILOT_COOKIE_SECURE !== '1') {
    throw new Error('Configure HAMMER_PILOT_COOKIE_SECURE=1 para o aplicativo em HTTPS.')
  }
  const clientId = process.env.HAMMER_PILOT_OIDC_CLIENT_ID?.trim()
  const secret = process.env.HAMMER_PILOT_OIDC_CLIENT_SECRET
  if (!clientId || !secret?.trim()) throw new Error('Configure o identificador e o segredo do cliente OpenID Connect no servidor.')
  const method = process.env.HAMMER_PILOT_OIDC_CLIENT_AUTH ?? 'client_secret_basic'
  if (method !== 'client_secret_basic' && method !== 'client_secret_post') {
    throw new Error('HAMMER_PILOT_OIDC_CLIENT_AUTH deve ser client_secret_basic ou client_secret_post.')
  }
  return { issuer, issuerId, origin: app.origin, callback: new URL(`${corporateLoginPath}/callback`, app), clientId, secret, method,
    allowLoopback: allowLoopback && issuer.protocol === 'http:' && app.protocol === 'http:' }
}

@Injectable()
export class AuthConfig {
  readonly provider: ReturnType<typeof providerConfig> | undefined
  readonly password: boolean
  readonly secure = process.env.HAMMER_PILOT_COOKIE_SECURE === '1'

  constructor() {
    const mode = process.env.HAMMER_PILOT_AUTH_MODE ?? 'password'
    if (mode !== 'password' && mode !== 'hybrid' && mode !== 'oidc') {
      throw new Error('HAMMER_PILOT_AUTH_MODE deve ser password, hybrid ou oidc.')
    }
    this.password = mode !== 'oidc'
    this.provider = mode === 'password' ? undefined : providerConfig()
    if (this.provider?.issuer.protocol === 'http:' && !this.provider.allowLoopback) {
      throw new Error('O provedor HTTP só pode ser usado com o aplicativo em loopback HTTP.')
    }
  }

  get options(): PilotAuthentication {
    return { password: this.password, issuer: this.provider?.issuerId ?? null }
  }
}

export async function hasUsableAdmin(db: Pool | PoolClient, config: AuthConfig) {
  const result = await db.query(`
    SELECT 1 FROM hammer_pilot.users u JOIN hammer_pilot.units n ON n.id = u.unit_id AND n.active
    JOIN hammer_pilot.user_profiles p ON p.user_id = u.id AND p.profile_id = $1
    WHERE u.active AND (($2::boolean AND u.password_hash IS NOT NULL) OR (u.oidc_issuer = $3 AND u.oidc_confirmed_at IS NOT NULL)) LIMIT 1
  `, [pilotAdminId, config.password, config.options.issuer])
  return Boolean(result.rowCount)
}
