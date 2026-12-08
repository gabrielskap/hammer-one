import { Injectable, NotFoundException } from '@nestjs/common'
import type { Request, Response } from 'express'
import * as oidc from 'openid-client'
import { corporateSubjectSchema } from '../../src/domain/model'
import { allowedProtocol, AuthConfig, corporateLoginPath } from './auth-config'
import { Database, transaction } from './database'
import { AuthService, digest, sessionSecret, tokenFrom } from './security'

const flowCookie = 'hammer_oidc'
const flowLifetime = 5 * 60 * 1000
type Flow = { state: string; nonce: string; verifier: string }
type Provider = NonNullable<AuthConfig['provider']>

@Injectable()
export class CorporateLogin {
  private connection?: Promise<oidc.Configuration>

  constructor(private readonly config: AuthConfig, private readonly database: Database, private readonly auth: AuthService) {}

  private get provider() {
    if (!this.config.provider) throw new NotFoundException('Login corporativo indisponível.')
    return this.config.provider
  }

  private discover(provider: Provider) {
    this.connection ??= (async () => {
      const authenticate = provider.method === 'client_secret_post' ? oidc.ClientSecretPost : oidc.ClientSecretBasic
      const config = await oidc.discovery(provider.issuer, provider.clientId, {}, authenticate(provider.secret), {
        timeout: 6,
        execute: provider.allowLoopback ? [oidc.allowInsecureRequests, oidc.enableNonRepudiationChecks] : [oidc.enableNonRepudiationChecks],
      })
      const metadata = config.serverMetadata()
      if (metadata.issuer !== provider.issuerId ||
        metadata.code_challenge_methods_supported && !metadata.code_challenge_methods_supported.includes('S256')) {
        throw new Error('O provedor não corresponde à configuração OpenID Connect.')
      }
      for (const address of [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri]) {
        const endpoint = address ? URL.parse(address) : null
        if (!endpoint || !allowedProtocol(endpoint, provider.allowLoopback) || endpoint.username || endpoint.password ||
          (provider.allowLoopback && endpoint.origin !== provider.issuer.origin)) {
          throw new Error('Endpoint OpenID Connect inválido.')
        }
      }
      return config
    })().catch(error => {
      this.connection = undefined
      throw error
    })
    return this.connection
  }

  private get cookieOptions() {
    return { httpOnly: true, secure: this.config.secure, sameSite: 'lax' as const, path: corporateLoginPath }
  }

  private returnToApp(response: Response, provider: Provider, issue?: 'denied' | 'unavailable') {
    const destination = new URL('/', provider.origin)
    if (issue) destination.searchParams.set('signin', issue)
    response.redirect(302, destination.href)
  }

  async start(request: Request, response: Response) {
    const provider = this.provider
    await this.auth.limitAttempts(request)
    try {
      const config = await this.discover(provider)
      const state = oidc.randomState()
      const nonce = oidc.randomNonce()
      const verifier = oidc.randomPKCECodeVerifier()
      const codeChallenge = await oidc.calculatePKCECodeChallenge(verifier)
      const target = oidc.buildAuthorizationUrl(config, {
        redirect_uri: provider.callback.href, scope: 'openid', response_type: 'code', response_mode: 'query',
        code_challenge: codeChallenge, code_challenge_method: 'S256', state, nonce,
      })
      const secret = sessionSecret()
      const previous = tokenFrom(request, flowCookie)
      await transaction(this.database.pool, async db => {
        await db.query('DELETE FROM hammer_pilot.oidc_flows WHERE expires_at <= now() OR token_hash = $1', [previous ? digest(previous) : null])
        await db.query(`
          INSERT INTO hammer_pilot.oidc_flows (token_hash, state, nonce, verifier, expires_at) VALUES ($1,$2,$3,$4,$5)
        `, [digest(secret), state, nonce, verifier, new Date(Date.now() + flowLifetime)])
      })
      response.cookie(flowCookie, secret, { ...this.cookieOptions, maxAge: flowLifetime })
      response.redirect(302, target.href)
    } catch {
      this.returnToApp(response, provider, 'unavailable')
    }
  }

  async finish(request: Request, response: Response) {
    const provider = this.provider
    const token = tokenFrom(request, flowCookie)
    response.clearCookie(flowCookie, this.cookieOptions)
    if (!token) return this.returnToApp(response, provider, 'denied')
    try {
      const { rows } = await this.database.pool.query<Flow>(`
        DELETE FROM hammer_pilot.oidc_flows WHERE token_hash = $1 AND expires_at > now()
        RETURNING state, nonce, verifier
      `, [digest(token)])
      const flow = rows[0]
      if (!flow) return this.returnToApp(response, provider, 'denied')
      const callback = new URL(provider.callback)
      callback.search = new URL(request.originalUrl, provider.origin).search
      const config = await this.discover(provider)
      const result = await oidc.authorizationCodeGrant(config, callback, {
        expectedState: flow.state, expectedNonce: flow.nonce, pkceCodeVerifier: flow.verifier, idTokenExpected: true,
      })
      const claims = result.claims()
      const subject = corporateSubjectSchema.safeParse(claims?.sub)
      if (!subject.success || claims?.iss !== provider.issuerId) return this.returnToApp(response, provider, 'denied')
      await this.auth.loginCorporate(subject.data, request, response)
      this.returnToApp(response, provider)
    } catch {
      this.returnToApp(response, provider, 'denied')
    }
  }
}
