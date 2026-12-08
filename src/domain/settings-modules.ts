import { z } from 'zod'
import { orgAncestors } from './access'
import { validCnpj } from './contracts'
import type { OrgUnit, User } from './model'

/** Validação simples de CPF (dígitos verificadores; aceita máscara). */
export function validCpf(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length !== 11 || /^(\d)\1+$/.test(digits)) return false
  const check = (length: number) => {
    const sum = Array.from({ length }, (_, index) => Number(digits[index]) * (length + 1 - index))
      .reduce((total, current) => total + current, 0)
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10])
}

export const companyProfileSchema = z.object({
  tradeName: z.string().trim().max(120, 'Use até 120 caracteres.'),
  legalName: z.string().trim().max(160, 'Use até 160 caracteres.'),
  cnpj: z.string().trim().max(20).refine(value => !value || validCnpj(value), 'Informe um CNPJ válido ou deixe em branco.'),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().max(254).pipe(z.email('Informe um e-mail válido.'))]),
  phone: z.string().trim().max(30, 'Use até 30 caracteres.'),
  website: z.string().trim().max(200, 'Use até 200 caracteres.'),
  zipCode: z.string().trim().max(15, 'Use até 15 caracteres.'),
  address: z.string().trim().max(240, 'Use até 240 caracteres.'),
  cityState: z.string().trim().max(100, 'Use até 100 caracteres.'),
  legalRepresentative: z.string().trim().max(120, 'Use até 120 caracteres.'),
  representativeCpf: z.string().trim().max(20).refine(value => !value || validCpf(value), 'Informe um CPF válido ou deixe em branco.'),
  businessHours: z.string().trim().max(100, 'Use até 100 caracteres.'),
  notes: z.string().trim().max(1000, 'Use até 1000 caracteres.'),
})
export type CompanyProfile = z.infer<typeof companyProfileSchema>

export const emptyCompanyProfile: CompanyProfile = {
  tradeName: '',
  legalName: '',
  cnpj: '',
  email: '',
  phone: '',
  website: '',
  zipCode: '',
  address: '',
  cityState: '',
  legalRepresentative: '',
  representativeCpf: '',
  businessHours: '',
  notes: '',
}

/** Mapeia os dados cadastrais da empresa para variáveis de modelos de contrato. */
export function companyToContractValues(company?: Partial<CompanyProfile> | null): Record<string, string> {
  if (!company) return {}
  const fullAddress = [company.address, company.cityState, company.zipCode].map(part => part?.trim()).filter(Boolean).join(' · ')
  const values: Record<string, string> = {}
  const name = company.legalName?.trim() || company.tradeName?.trim()
  if (name) values.contratada_nome = name
  if (company.cnpj?.trim()) values.contratada_cnpj = company.cnpj.trim()
  if (fullAddress) values.contratada_endereco = fullAddress
  if (company.legalRepresentative?.trim()) values.contratada_representante = company.legalRepresentative.trim()
  if (company.representativeCpf?.trim()) values.contratada_representante_cpf = company.representativeCpf.trim()
  if (company.cityState?.trim()) {
    values.cidade = company.cityState.trim()
    values.foro_comarca = company.cityState.trim()
  }
  return values
}

export const integrationIds = ['whatsapp', 'ai', 'email', 'signature', 'webhook'] as const
export type IntegrationId = (typeof integrationIds)[number]

export interface IntegrationDefinition {
  id: IntegrationId
  name: string
  description: string
  providers: readonly { id: string; label: string }[]
  endpointPlaceholder: string
  identifierLabel: string
  identifierPlaceholder: string
  supportsSecret: boolean
  secretLabel?: string
}

export const integrationCatalog: readonly IntegrationDefinition[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp Business',
    description: 'Envio de notificações e atendimento via API oficial ou gateway conectado.',
    providers: [
      { id: 'meta', label: 'Meta Cloud API' },
      { id: 'evolution', label: 'Evolution API' },
      { id: 'zapi', label: 'Z-API' },
      { id: 'custom', label: 'Outro gateway' },
    ],
    endpointPlaceholder: 'https://graph.facebook.com/v20.0',
    identifierLabel: 'ID da instância / Phone Number ID',
    identifierPlaceholder: 'Ex.: 104859203948572',
    supportsSecret: true,
    secretLabel: 'Token de verificação do webhook',
  },
  {
    id: 'ai',
    name: 'Modelos de IA',
    description: 'Chave de API para assistente corporativo, resumo e apoio documental.',
    providers: [
      { id: 'gemini', label: 'Google Gemini' },
      { id: 'openai', label: 'OpenAI' },
      { id: 'anthropic', label: 'Anthropic Claude' },
      { id: 'compatible', label: 'Endpoint compatível (OpenAI)' },
    ],
    endpointPlaceholder: 'https://generativelanguage.googleapis.com',
    identifierLabel: 'Modelo padrão',
    identifierPlaceholder: 'Ex.: gemini-2.5-pro ou gpt-4o',
    supportsSecret: false,
  },
  {
    id: 'email',
    name: 'E-mail transacional',
    description: 'Configuração de provedor externo de e-mail para alertas e notificações.',
    providers: [
      { id: 'smtp', label: 'SMTP / Relé corporativo' },
      { id: 'resend', label: 'Resend' },
      { id: 'sendgrid', label: 'SendGrid' },
      { id: 'ses', label: 'Amazon SES' },
    ],
    endpointPlaceholder: 'https://api.resend.com ou smtps://smtp.empresa.com.br',
    identifierLabel: 'Remetente padrão (From)',
    identifierPlaceholder: 'Ex.: Hammer One <nao-responda@empresa.com.br>',
    supportsSecret: true,
    secretLabel: 'Segredo / Senha adicional',
  },
  {
    id: 'signature',
    name: 'Assinatura eletrônica',
    description: 'Conexão com provedor de assinatura digital para envio de contratos.',
    providers: [
      { id: 'clicksign', label: 'Clicksign' },
      { id: 'zapsign', label: 'ZapSign' },
      { id: 'docusign', label: 'DocuSign' },
      { id: 'custom', label: 'Outro provedor' },
    ],
    endpointPlaceholder: 'https://app.clicksign.com/api/v1',
    identifierLabel: 'ID da conta / Organização',
    identifierPlaceholder: 'Ex.: org-hammer-001',
    supportsSecret: true,
    secretLabel: 'Segredo HMAC do webhook',
  },
  {
    id: 'webhook',
    name: 'API externa e Webhooks',
    description: 'Integração bidirecional com ERP, contabilidade e sistemas legados.',
    providers: [
      { id: 'rest', label: 'API REST / JSON' },
      { id: 'erp', label: 'Conector ERP / Contábil' },
      { id: 'webhook', label: 'Webhook assinado' },
    ],
    endpointPlaceholder: 'https://api.erp-parceiro.com.br/v1',
    identifierLabel: 'Identificador / Client ID',
    identifierPlaceholder: 'Ex.: hammer-one-prod',
    supportsSecret: true,
    secretLabel: 'Segredo de assinatura / Client Secret',
  },
]

const endpointUrlSchema = z.string().trim().max(300).refine(value => {
  if (!value) return true
  const parsed = URL.parse(value)
  return Boolean(parsed && ['http:', 'https:', 'smtp:', 'smtps:'].includes(parsed.protocol))
}, 'Informe uma URL válida (https://, http://, smtp:// ou smtps://).')

export const integrationInputSchema = z.object({
  id: z.enum(integrationIds),
  provider: z.string().trim().max(60),
  enabled: z.boolean(),
  environment: z.enum(['production', 'sandbox']),
  endpointUrl: endpointUrlSchema,
  accountIdentifier: z.string().trim().max(160),
  apiKey: z.string().trim().max(500).optional(),
  clearApiKey: z.boolean().optional(),
  apiSecret: z.string().trim().max(500).optional(),
  clearApiSecret: z.boolean().optional(),
  extraHeaders: z.string().trim().max(1000),
})
export type IntegrationInput = z.infer<typeof integrationInputSchema>

export const integrationViewSchema = z.object({
  id: z.enum(integrationIds),
  provider: z.string(),
  enabled: z.boolean(),
  environment: z.enum(['production', 'sandbox']),
  endpointUrl: z.string(),
  accountIdentifier: z.string(),
  hasApiKey: z.boolean(),
  apiKeyHint: z.string(),
  hasApiSecret: z.boolean(),
  apiSecretHint: z.string(),
  extraHeaders: z.string(),
  lastTestedAt: z.string(),
  lastTestStatus: z.enum(['', 'ok', 'error']),
  lastTestMessage: z.string(),
  updatedAt: z.string(),
})
export type IntegrationView = z.infer<typeof integrationViewSchema>

export const integrationTestResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  testedAt: z.string(),
})
export type IntegrationTestResult = z.infer<typeof integrationTestResultSchema>

export const lgpdTargetModes = {
  all: 'Todos os usuários ativos',
  profiles: 'Perfis de acesso selecionados',
  units: 'Unidades organizacionais selecionadas',
  users: 'Usuários específicos selecionados',
} as const
export type LgpdTargetMode = keyof typeof lgpdTargetModes

export const lgpdPolicySchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(3, 'Informe um título com pelo menos 3 caracteres.').max(160, 'Use até 160 caracteres.'),
  version: z.string().trim().min(1, 'Informe a versão do termo.').max(30, 'Use até 30 caracteres.'),
  content: z.string().trim().max(30_000, 'Use até 30.000 caracteres.'),
  dpoName: z.string().trim().max(120, 'Use até 120 caracteres.'),
  dpoEmail: z.union([z.literal(''), z.string().trim().toLowerCase().max(254).pipe(z.email('Informe um e-mail válido.'))]),
  targetMode: z.enum(['all', 'profiles', 'units', 'users']),
  targetIds: z.array(z.string().min(1)),
  requireOnVersionChange: z.boolean(),
}).superRefine((policy, context) => {
  if (policy.enabled && policy.content.trim().length < 20) {
    context.addIssue({ code: 'custom', path: ['content'], message: 'Informe o texto completo do termo LGPD (mínimo 20 caracteres).' })
  }
  if (policy.enabled && policy.targetMode !== 'all' && policy.targetIds.length === 0) {
    context.addIssue({ code: 'custom', path: ['targetIds'], message: 'Selecione ao menos um item para o público obrigatório.' })
  }
})
export type LgpdPolicy = z.infer<typeof lgpdPolicySchema>

export const lgpdPromptSchema = z.object({
  required: z.boolean(),
  pending: z.boolean(),
  title: z.string(),
  version: z.string(),
  content: z.string(),
  dpoName: z.string(),
  dpoEmail: z.string(),
  acceptedAt: z.string().optional(),
})
export type LgpdPrompt = z.infer<typeof lgpdPromptSchema>

export const lgpdAcceptanceRowSchema = z.object({
  userId: z.string(),
  userName: z.string(),
  userEmail: z.string(),
  unitName: z.string(),
  required: z.boolean(),
  accepted: z.boolean(),
  acceptedVersion: z.string(),
  acceptedAt: z.string(),
})
export type LgpdAcceptanceRow = z.infer<typeof lgpdAcceptanceRowSchema>

export const lgpdOverviewSchema = z.object({
  policy: lgpdPolicySchema,
  acceptances: z.array(lgpdAcceptanceRowSchema),
})
export type LgpdOverview = z.infer<typeof lgpdOverviewSchema>

/** Determina se um usuário específico está enquadrado na política LGPD vigente. */
export function userRequiresLgpd(
  policy: Pick<LgpdPolicy, 'enabled' | 'content' | 'targetMode' | 'targetIds'>,
  user: Pick<User, 'id' | 'active' | 'organizationId' | 'profileIds'>,
  org: readonly OrgUnit[],
) {
  if (!policy.enabled || !policy.content.trim() || !user.active) return false
  if (policy.targetMode === 'all') return true
  if (!policy.targetIds.length) return false
  if (policy.targetMode === 'users') return policy.targetIds.includes(user.id)
  if (policy.targetMode === 'profiles') return user.profileIds.some(id => policy.targetIds.includes(id))
  const chain = orgAncestors(user.organizationId, [...org])
  return chain.some(unit => policy.targetIds.includes(unit.id))
}
