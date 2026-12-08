import { BadRequestException, Injectable } from '@nestjs/common'
import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import type { PoolClient } from 'pg'
import {
  emptyCompanyProfile,
  integrationCatalog,
  userRequiresLgpd,
  type CompanyProfile,
  type IntegrationId,
  type IntegrationInput,
  type IntegrationTestResult,
  type IntegrationView,
  type LgpdAcceptanceRow,
  type LgpdOverview,
  type LgpdPolicy,
  type LgpdPrompt,
} from '../../src/domain/settings-modules'
import { Database, transaction } from './database'
import { audit, authorize, readDirectory, requireAccess, requireSession, writeWithAccess, type DirectoryAccess } from './directory'
import type { Actor } from './security'
import { setting } from './settings'

function integrationSecretKey() {
  const source = setting('INTEGRATION_KEY')?.trim() || setting('DATABASE_URL')?.trim() || 'hammer-one-dev-integration-key'
  return createHash('sha256').update(source).digest()
}

function encryptSecret(plain: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', integrationSecretKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`
}

function maskSecret(plain: string) {
  const trimmed = plain.trim()
  if (!trimmed) return ''
  return trimmed.length <= 4 ? '••••' : `••••${trimmed.slice(-4)}`
}

export async function readCompanyProfile(db: PoolClient): Promise<CompanyProfile> {
  const { rows: [row] } = await db.query<CompanyProfile>(`
    SELECT trade_name AS "tradeName", legal_name AS "legalName", cnpj, email, phone, website,
      zip_code AS "zipCode", address, city_state AS "cityState", legal_representative AS "legalRepresentative",
      representative_cpf AS "representativeCpf", business_hours AS "businessHours", notes
    FROM hammer_one.company_profile WHERE singleton
  `)
  return row ?? emptyCompanyProfile
}

async function readLgpdPolicyRow(db: PoolClient): Promise<LgpdPolicy> {
  const { rows: [row] } = await db.query<LgpdPolicy>(`
    SELECT enabled, title, version, content, dpo_name AS "dpoName", dpo_email AS "dpoEmail",
      target_mode AS "targetMode", target_ids AS "targetIds", require_on_version_change AS "requireOnVersionChange"
    FROM hammer_one.lgpd_policy WHERE singleton
  `)
  return row ?? {
    enabled: false,
    title: 'Termo de Privacidade e Proteção de Dados (LGPD)',
    version: '1.0',
    content: '',
    dpoName: '',
    dpoEmail: '',
    targetMode: 'all',
    targetIds: [],
    requireOnVersionChange: true,
  }
}

export async function readLgpdPrompt(db: PoolClient, access: DirectoryAccess): Promise<LgpdPrompt> {
  const policy = await readLgpdPolicyRow(db)
  const required = userRequiresLgpd(policy, access.user, access.org)
  if (!required) {
    return {
      required: false,
      pending: false,
      title: policy.title,
      version: policy.version,
      content: '',
      dpoName: policy.dpoName,
      dpoEmail: policy.dpoEmail,
    }
  }
  const { rows } = await db.query<{ termVersion: string; acceptedAt: Date }>(`
    SELECT term_version AS "termVersion", accepted_at AS "acceptedAt"
    FROM hammer_one.lgpd_acceptances
    WHERE user_id = $1
    ORDER BY accepted_at DESC
  `, [access.user.id])
  const match = policy.requireOnVersionChange
    ? rows.find(row => row.termVersion === policy.version)
    : rows[0]
  return {
    required: true,
    pending: !match,
    title: policy.title,
    version: policy.version,
    content: match ? '' : policy.content,
    dpoName: policy.dpoName,
    dpoEmail: policy.dpoEmail,
    acceptedAt: match?.acceptedAt.toISOString(),
  }
}

type IntegrationDbRow = {
  id: IntegrationId
  provider: string
  enabled: boolean
  environment: 'production' | 'sandbox'
  endpointUrl: string
  accountIdentifier: string
  hasApiKey: boolean
  apiKeyHint: string
  hasApiSecret: boolean
  apiSecretHint: string
  extraHeaders: string
  lastTestedAt: Date | null
  lastTestStatus: '' | 'ok' | 'error'
  lastTestMessage: string
  updatedAt: Date | null
}

function defaultIntegrationView(id: IntegrationId): IntegrationView {
  const def = integrationCatalog.find(item => item.id === id)!
  return {
    id,
    provider: def.providers[0]?.id ?? '',
    enabled: false,
    environment: 'production',
    endpointUrl: '',
    accountIdentifier: '',
    hasApiKey: false,
    apiKeyHint: '',
    hasApiSecret: false,
    apiSecretHint: '',
    extraHeaders: '',
    lastTestedAt: '',
    lastTestStatus: '',
    lastTestMessage: '',
    updatedAt: '',
  }
}

function isBlockedEndpointHost(hostname: string) {
  const host = hostname.toLowerCase()
  return host === '169.254.169.254' || host === 'metadata.google.internal' || host.startsWith('169.254.')
}

@Injectable()
export class SettingsModulesService {
  constructor(private readonly database: Database) {}

  async saveCompanyProfile(actor: Actor, input: CompanyProfile) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('settings', 'read') && access.can('settings', 'update'))
      await db.query(`
        INSERT INTO hammer_one.company_profile (
          singleton, trade_name, legal_name, cnpj, email, phone, website, zip_code, address, city_state,
          legal_representative, representative_cpf, business_hours, notes, updated_at
        ) VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now())
        ON CONFLICT (singleton) DO UPDATE SET
          trade_name = EXCLUDED.trade_name,
          legal_name = EXCLUDED.legal_name,
          cnpj = EXCLUDED.cnpj,
          email = EXCLUDED.email,
          phone = EXCLUDED.phone,
          website = EXCLUDED.website,
          zip_code = EXCLUDED.zip_code,
          address = EXCLUDED.address,
          city_state = EXCLUDED.city_state,
          legal_representative = EXCLUDED.legal_representative,
          representative_cpf = EXCLUDED.representative_cpf,
          business_hours = EXCLUDED.business_hours,
          notes = EXCLUDED.notes,
          updated_at = now()
      `, [
        input.tradeName, input.legalName, input.cnpj, input.email, input.phone, input.website, input.zipCode,
        input.address, input.cityState, input.legalRepresentative, input.representativeCpf, input.businessHours, input.notes,
      ])
      await audit(db, actor, 'settings', 'Dados da empresa atualizados', input.tradeName || input.legalName || 'Empresa')
    })
  }

  async listIntegrations(actor: Actor): Promise<IntegrationView[]> {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireAccess(access.can('settings', 'read'))
      const { rows } = await db.query<IntegrationDbRow>(`
        SELECT id, provider, enabled, environment, endpoint_url AS "endpointUrl", account_identifier AS "accountIdentifier",
          (api_key_encrypted <> '') AS "hasApiKey", api_key_hint AS "apiKeyHint",
          (api_secret_encrypted <> '') AS "hasApiSecret", api_secret_hint AS "apiSecretHint",
          extra_headers AS "extraHeaders", last_tested_at AS "lastTestedAt",
          last_test_status AS "lastTestStatus", last_test_message AS "lastTestMessage", updated_at AS "updatedAt"
        FROM hammer_one.integration_configs
      `)
      const byId = new Map(rows.map(row => [row.id, row]))
      return integrationCatalog.map(def => {
        const saved = byId.get(def.id)
        if (!saved) return defaultIntegrationView(def.id)
        return {
          ...saved,
          lastTestedAt: saved.lastTestedAt?.toISOString() ?? '',
          updatedAt: saved.updatedAt?.toISOString() ?? '',
        }
      })
    }, true)
  }

  async saveIntegration(actor: Actor, input: IntegrationInput) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('settings', 'read') && access.can('settings', 'update'))
      const def = integrationCatalog.find(item => item.id === input.id)
      if (!def) throw new BadRequestException('Integração desconhecida.')

      const { rows: [existing] } = await db.query<{
        apiKeyEncrypted: string; apiKeyHint: string; apiSecretEncrypted: string; apiSecretHint: string
      }>(`
        SELECT api_key_encrypted AS "apiKeyEncrypted", api_key_hint AS "apiKeyHint",
          api_secret_encrypted AS "apiSecretEncrypted", api_secret_hint AS "apiSecretHint"
        FROM hammer_one.integration_configs WHERE id = $1 FOR UPDATE
      `, [input.id])

      const apiKeyEncrypted = input.clearApiKey ? ''
        : input.apiKey ? encryptSecret(input.apiKey)
        : existing?.apiKeyEncrypted ?? ''
      const apiKeyHint = input.clearApiKey ? ''
        : input.apiKey ? maskSecret(input.apiKey)
        : existing?.apiKeyHint ?? ''

      const apiSecretEncrypted = input.clearApiSecret ? ''
        : input.apiSecret ? encryptSecret(input.apiSecret)
        : existing?.apiSecretEncrypted ?? ''
      const apiSecretHint = input.clearApiSecret ? ''
        : input.apiSecret ? maskSecret(input.apiSecret)
        : existing?.apiSecretHint ?? ''

      await db.query(`
        INSERT INTO hammer_one.integration_configs (
          id, provider, enabled, environment, endpoint_url, account_identifier,
          api_key_encrypted, api_key_hint, api_secret_encrypted, api_secret_hint, extra_headers, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
        ON CONFLICT (id) DO UPDATE SET
          provider = EXCLUDED.provider,
          enabled = EXCLUDED.enabled,
          environment = EXCLUDED.environment,
          endpoint_url = EXCLUDED.endpoint_url,
          account_identifier = EXCLUDED.account_identifier,
          api_key_encrypted = EXCLUDED.api_key_encrypted,
          api_key_hint = EXCLUDED.api_key_hint,
          api_secret_encrypted = EXCLUDED.api_secret_encrypted,
          api_secret_hint = EXCLUDED.api_secret_hint,
          extra_headers = EXCLUDED.extra_headers,
          updated_at = now()
      `, [
        input.id, input.provider, input.enabled, input.environment, input.endpointUrl, input.accountIdentifier,
        apiKeyEncrypted, apiKeyHint, apiSecretEncrypted, apiSecretHint, input.extraHeaders,
      ])
      await audit(db, actor, 'settings', 'Integração atualizada', `${def.name} · ${input.enabled ? 'ativa' : 'inativa'}`)
    })
  }

  async testIntegration(actor: Actor, id: IntegrationId): Promise<IntegrationTestResult> {
    const def = integrationCatalog.find(item => item.id === id)
    if (!def) throw new BadRequestException('Integração desconhecida.')

    const saved = await transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireAccess(access.can('settings', 'read') && access.can('settings', 'update'))
      const { rows: [row] } = await db.query<{
        provider: string; endpointUrl: string; hasApiKey: boolean
      }>(`
        SELECT provider, endpoint_url AS "endpointUrl", (api_key_encrypted <> '') AS "hasApiKey"
        FROM hammer_one.integration_configs WHERE id = $1
      `, [id])
      return row
    }, true)

    let ok = false
    let message = ''

    if (!saved || (!saved.hasApiKey && !saved.endpointUrl)) {
      message = 'Salve uma chave de API ou um endpoint antes de testar a conexão.'
    } else if (saved.endpointUrl) {
      const parsed = URL.parse(saved.endpointUrl)
      if (!parsed) {
        message = 'URL do endpoint inválida.'
      } else if (isBlockedEndpointHost(parsed.hostname)) {
        message = 'Endereço de destino bloqueado por segurança.'
      } else if (parsed.protocol === 'smtp:' || parsed.protocol === 'smtps:') {
        ok = Boolean(parsed.hostname)
        message = ok ? `Configuração SMTP validada para ${parsed.hostname}.` : 'Informe o host SMTP válido.'
      } else {
        try {
          const response = await fetch(parsed.href, {
            method: 'HEAD',
            redirect: 'manual',
            signal: AbortSignal.timeout(3500),
          })
          ok = response.status < 500
          message = ok
            ? `Endpoint acessível (HTTP ${response.status}).${saved.hasApiKey ? ' Chave armazenada.' : ''}`
            : `O servidor remoto respondeu com HTTP ${response.status}.`
        } catch (error) {
          message = `Não foi possível alcançar o endpoint (${error instanceof Error ? error.message : 'falha de rede'}).`
        }
      }
    } else {
      ok = saved.hasApiKey
      message = ok
        ? `Chave de API salva para ${saved.provider || def.name}.`
        : 'Informe a chave de API para concluir a configuração.'
    }

    const testedAt = new Date()
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('settings', 'read') && access.can('settings', 'update'))
      await db.query(`
        UPDATE hammer_one.integration_configs
        SET last_tested_at = $2, last_test_status = $3, last_test_message = $4
        WHERE id = $1
      `, [id, testedAt, ok ? 'ok' : 'error', message.slice(0, 240)])
      await audit(db, actor, 'settings', 'Teste de integração', `${def.name} · ${ok ? 'ok' : 'falha'}`)
    })

    return { ok, message, testedAt: testedAt.toISOString() }
  }

  async getLgpdOverview(actor: Actor): Promise<LgpdOverview> {
    return transaction(this.database.pool, async db => {
      await requireSession(db, actor)
      const access = authorize(await readDirectory(db), actor)
      requireAccess(access.can('settings', 'read'))
      const policy = await readLgpdPolicyRow(db)
      const { rows: acceptedRows } = await db.query<{ userId: string; termVersion: string; acceptedAt: Date }>(`
        SELECT user_id AS "userId", term_version AS "termVersion", accepted_at AS "acceptedAt"
        FROM hammer_one.lgpd_acceptances
        ORDER BY accepted_at DESC
      `)
      const unitNames = new Map(access.org.map(unit => [unit.id, unit.name]))
      const acceptances: LgpdAcceptanceRow[] = access.users
        .filter(user => user.active)
        .map(user => {
          const userRows = acceptedRows.filter(row => row.userId === user.id)
          const match = policy.requireOnVersionChange
            ? userRows.find(row => row.termVersion === policy.version)
            : userRows[0]
          const required = userRequiresLgpd(policy, user, access.org)
          return {
            userId: user.id,
            userName: user.name,
            userEmail: user.email,
            unitName: unitNames.get(user.organizationId) ?? '—',
            required,
            accepted: Boolean(match),
            acceptedVersion: match?.termVersion ?? '',
            acceptedAt: match?.acceptedAt.toISOString() ?? '',
          }
        })
      return { policy, acceptances }
    }, true)
  }

  async saveLgpdPolicy(actor: Actor, input: LgpdPolicy) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      requireAccess(access.can('settings', 'read') && access.can('settings', 'update'))
      const cleanTargets = input.targetMode === 'all' ? [] : [...new Set(input.targetIds)]
      await db.query(`
        INSERT INTO hammer_one.lgpd_policy (
          singleton, enabled, title, version, content, dpo_name, dpo_email,
          target_mode, target_ids, require_on_version_change, updated_at
        ) VALUES (true, $1, $2, $3, $4, $5, $6, $7, $8, $9, now())
        ON CONFLICT (singleton) DO UPDATE SET
          enabled = EXCLUDED.enabled,
          title = EXCLUDED.title,
          version = EXCLUDED.version,
          content = EXCLUDED.content,
          dpo_name = EXCLUDED.dpo_name,
          dpo_email = EXCLUDED.dpo_email,
          target_mode = EXCLUDED.target_mode,
          target_ids = EXCLUDED.target_ids,
          require_on_version_change = EXCLUDED.require_on_version_change,
          updated_at = now()
      `, [
        input.enabled, input.title, input.version, input.content, input.dpoName, input.dpoEmail,
        input.targetMode, cleanTargets, input.requireOnVersionChange,
      ])
      await audit(db, actor, 'settings', 'Política LGPD atualizada', `Versão ${input.version} · ${input.enabled ? 'ativa' : 'inativa'}`)
    })
  }

  async acceptLgpd(actor: Actor, ipAddress: string, userAgent: string) {
    await writeWithAccess(this.database.pool, actor, async (db, access) => {
      const policy = await readLgpdPolicyRow(db)
      if (!userRequiresLgpd(policy, access.user, access.org)) return
      await db.query(`
        INSERT INTO hammer_one.lgpd_acceptances (user_id, term_version, accepted_at, ip_address, user_agent)
        VALUES ($1, $2, now(), $3, $4)
        ON CONFLICT (user_id, term_version) DO UPDATE SET
          accepted_at = now(),
          ip_address = EXCLUDED.ip_address,
          user_agent = EXCLUDED.user_agent
      `, [access.user.id, policy.version, ipAddress.slice(0, 100), userAgent.slice(0, 300)])
      await audit(db, actor, 'settings', 'Termo LGPD aceito', `${access.user.name} · v${policy.version}`)
    })
  }
}
