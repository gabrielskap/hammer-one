import { Injectable } from '@nestjs/common'
import type { Pool, PoolClient } from 'pg'
import { adminProfileId, type AuthenticationOptions } from '../../src/domain/authorization'
import { setting } from './settings'

export const corporateLoginPath = '/api/auth/corporate'
const loopbackHosts = new Set(['127.0.0.1', '[::1]', 'localhost'])

export function allowedProtocol(url: URL, allowLoopback: boolean) {
  return url.protocol === 'https:' || (allowLoopback && url.protocol === 'http:' && loopbackHosts.has(url.hostname))
}

function urlSetting(name: string, allowLoopback: boolean) {
  const value = setting(name)?.trim()
  const url = value ? URL.parse(value) : null
  if (!url || !allowedProtocol(url, allowLoopback) || url.username || url.password || url.search || url.hash) {
    throw new Error(`Configure HAMMER_${name} com um endereço HTTPS válido.`)
  }
  return url
}

/**
 * Caminho de retorno cadastrado no provedor. O padrão é /api/auth/corporate/callback. Clientes registrados na fase piloto
 * usam /api/pilot/auth/corporate/callback: informe esse valor em HAMMER_OIDC_CALLBACK_PATH até atualizar o cadastro no provedor.
 */
function callbackPath() {
  const path = setting('OIDC_CALLBACK_PATH')?.trim() || `${corporateLoginPath}/callback`
  if (!['/api/auth/corporate/callback', '/api/pilot/auth/corporate/callback'].includes(path)) {
    throw new Error('HAMMER_OIDC_CALLBACK_PATH deve ser /api/auth/corporate/callback ou /api/pilot/auth/corporate/callback.')
  }
  return path
}

function providerConfig() {
  const allowLoopback = setting('OIDC_ALLOW_LOOPBACK_HTTP') === '1'
  const issuer = urlSetting('OIDC_ISSUER', allowLoopback)
  const issuerId = setting('OIDC_ISSUER')!.trim()
  const app = urlSetting('PUBLIC_ORIGIN', allowLoopback)
  if (app.pathname !== '/') throw new Error('HAMMER_PUBLIC_ORIGIN deve conter apenas a origem do aplicativo.')
  if (app.protocol === 'https:' && setting('COOKIE_SECURE') !== '1') {
    throw new Error('Configure HAMMER_COOKIE_SECURE=1 para o aplicativo em HTTPS.')
  }
  const clientId = setting('OIDC_CLIENT_ID')?.trim()
  const secret = setting('OIDC_CLIENT_SECRET')
  if (!clientId || !secret?.trim()) throw new Error('Configure o identificador e o segredo do cliente OpenID Connect no servidor.')
  const method = setting('OIDC_CLIENT_AUTH') ?? 'client_secret_basic'
  if (method !== 'client_secret_basic' && method !== 'client_secret_post') {
    throw new Error('HAMMER_OIDC_CLIENT_AUTH deve ser client_secret_basic ou client_secret_post.')
  }
  return { issuer, issuerId, origin: app.origin, callback: new URL(callbackPath(), app), clientId, secret, method,
    allowLoopback: allowLoopback && issuer.protocol === 'http:' && app.protocol === 'http:' }
}

@Injectable()
export class AuthConfig {
  readonly provider: ReturnType<typeof providerConfig> | undefined
  readonly password: boolean
  readonly secure = setting('COOKIE_SECURE') === '1'

  constructor() {
    const mode = setting('AUTH_MODE') ?? 'password'
    if (mode !== 'password' && mode !== 'hybrid' && mode !== 'oidc') {
      throw new Error('HAMMER_AUTH_MODE deve ser password, hybrid ou oidc.')
    }
    this.password = mode !== 'oidc'
    this.provider = mode === 'password' ? undefined : providerConfig()
    if (this.provider?.issuer.protocol === 'http:' && !this.provider.allowLoopback) {
      throw new Error('O provedor HTTP só pode ser usado com o aplicativo em loopback HTTP.')
    }
  }

  get options(): AuthenticationOptions {
    return { password: this.password, issuer: this.provider?.issuerId ?? null }
  }
}

export async function hasUsableAdmin(db: Pool | PoolClient, config: AuthConfig) {
  const result = await db.query(`
    SELECT 1 FROM hammer_one.users u JOIN hammer_one.units n ON n.id = u.unit_id AND n.active
    JOIN hammer_one.user_profiles p ON p.user_id = u.id AND p.profile_id = $1
    WHERE u.active AND (($2::boolean AND u.password_hash IS NOT NULL) OR (u.oidc_issuer = $3 AND u.oidc_confirmed_at IS NOT NULL)) LIMIT 1
  `, [adminProfileId, config.password, config.options.issuer])
  return Boolean(result.rowCount)
}
