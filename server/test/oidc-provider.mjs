import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')

export async function testIdentityProvider(appOrigin) {
  const secret = randomUUID()
  const clientId = 'hammer-pilot-integration'
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...publicKey.export({ format: 'jwk' }), use: 'sig', alg: 'RS256', kid: 'hammer-test' }
  const callback = `${appOrigin}/api/pilot/auth/corporate/callback`
  const codes = new Map()
  let account = { sub: 'viewer-federated' }
  let issuer
  let origin

  const server = createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, origin)
    const json = (body, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    if (pathname === '/provider/.well-known/openid-configuration') {
      return json({
        issuer, authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/token`, jwks_uri: `${origin}/keys`,
        response_types_supported: ['code'], grant_types_supported: ['authorization_code'], subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'], token_endpoint_auth_methods_supported: ['client_secret_basic'],
        code_challenge_methods_supported: ['S256'],
      })
    }
    if (pathname === '/keys') return json({ keys: [jwk] })
    if (pathname === '/authorize') {
      if (searchParams.get('client_id') !== clientId || searchParams.get('redirect_uri') !== callback ||
        searchParams.get('scope') !== 'openid' || searchParams.get('code_challenge_method') !== 'S256' ||
        !searchParams.get('state') || !searchParams.get('nonce')) return json({ error: 'invalid_request' }, 400)
      const code = randomUUID()
      codes.set(code, { account, challenge: searchParams.get('code_challenge'), nonce: searchParams.get('nonce') })
      const destination = new URL(callback)
      destination.searchParams.set('code', code)
      destination.searchParams.set('state', searchParams.get('state'))
      return res.writeHead(302, { location: destination.href }).end()
    }
    if (pathname === '/token' && req.method === 'POST') {
      const [scheme, credentials] = (req.headers.authorization ?? '').split(' ')
      const [id, password] = Buffer.from(credentials ?? '', 'base64').toString().split(':')
      const fields = new URLSearchParams(`id=${id}&secret=${password}`)
      if (scheme !== 'Basic' || fields.get('id') !== clientId || fields.get('secret') !== secret) {
        return json({ error: 'invalid_client' }, 401)
      }
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = new URLSearchParams(Buffer.concat(chunks).toString())
      const code = body.get('code')
      const issued = codes.get(code)
      codes.delete(code)
      const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url')
      if (body.get('grant_type') !== 'authorization_code' || body.get('redirect_uri') !== callback || issued?.challenge !== challenge) {
        return json({ error: 'invalid_grant' }, 400)
      }
      const now = Math.floor(Date.now() / 1000)
      const assertion = [encode({ alg: 'RS256', kid: jwk.kid }), encode({
        iss: issuer, sub: issued.account.sub, aud: clientId, iat: now, exp: now + 120,
        nonce: issued.account.wrongNonce ? 'nonce-incorreto' : issued.nonce, email: issued.account.email, email_verified: true,
      })].join('.')
      const signature = sign('RSA-SHA256', Buffer.from(assertion), privateKey).toString('base64url')
      return json({ token_type: 'Bearer', expires_in: 120, access_token: randomUUID(), id_token: `${assertion}.${signature}` })
    }
    return json({ error: 'not_found' }, 404)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = `http://127.0.0.1:${server.address().port}`
  issuer = `${origin}/provider`
  return { issuer, clientId, secret, select: value => { account = value }, close: () => new Promise(resolve => server.close(resolve)) }
}
