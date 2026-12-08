import { describe, expect, it } from 'vitest'
import {
  companyProfileSchema,
  companyToContractValues,
  emptyCompanyProfile,
  integrationInputSchema,
  lgpdPolicySchema,
  userRequiresLgpd,
  validCpf,
} from './settings-modules'
import type { OrgUnit, User } from './model'

describe('settings-modules domain', () => {
  it('valida dados da empresa e converte para variáveis de contrato', () => {
    expect(validCpf('52998224725')).toBe(true)
    expect(validCpf('11111111111')).toBe(false)

    const valid = companyProfileSchema.safeParse({
      ...emptyCompanyProfile,
      tradeName: 'Hammer Consult',
      legalName: 'Hammer Consultoria Ltda',
      cnpj: '11.222.333/0001-81',
      email: 'contato@hammer.com.br',
      address: 'Av. Paulista, 1000',
      cityState: 'São Paulo - SP',
      zipCode: '01310-100',
      legalRepresentative: 'Maria Silva',
      representativeCpf: '529.982.247-25',
    })
    expect(valid.success).toBe(true)
    if (!valid.success) return

    expect(companyToContractValues(valid.data)).toEqual({
      contratada_nome: 'Hammer Consultoria Ltda',
      contratada_cnpj: '11.222.333/0001-81',
      contratada_endereco: 'Av. Paulista, 1000 · São Paulo - SP · 01310-100',
      contratada_representante: 'Maria Silva',
      contratada_representante_cpf: '529.982.247-25',
      cidade: 'São Paulo - SP',
      foro_comarca: 'São Paulo - SP',
    })
  })

  it('valida URLs permitidas nas integrações', () => {
    const ok = integrationInputSchema.safeParse({
      id: 'ai',
      provider: 'gemini',
      enabled: true,
      environment: 'production',
      endpointUrl: 'https://generativelanguage.googleapis.com',
      accountIdentifier: 'gemini-2.5-pro',
      apiKey: 'secret-key',
      extraHeaders: '',
    })
    expect(ok.success).toBe(true)

    const badUrl = integrationInputSchema.safeParse({
      id: 'webhook',
      provider: 'rest',
      enabled: true,
      environment: 'sandbox',
      endpointUrl: 'ftp://invalid.example.com',
      accountIdentifier: '',
      extraHeaders: '',
    })
    expect(badUrl.success).toBe(false)
  })

  it('valida parametrização LGPD e avalia público-alvo com hierarquia', () => {
    const missingContent = lgpdPolicySchema.safeParse({
      enabled: true,
      title: 'Termo LGPD',
      version: '1.0',
      content: 'Curto',
      dpoName: '',
      dpoEmail: '',
      targetMode: 'all',
      targetIds: [],
      requireOnVersionChange: true,
    })
    expect(missingContent.success).toBe(false)

    const missingTarget = lgpdPolicySchema.safeParse({
      enabled: true,
      title: 'Termo LGPD',
      version: '1.0',
      content: 'Texto completo do termo de privacidade e tratamento de dados pessoais.',
      dpoName: '',
      dpoEmail: '',
      targetMode: 'profiles',
      targetIds: [],
      requireOnVersionChange: true,
    })
    expect(missingTarget.success).toBe(false)

    const org: OrgUnit[] = [
      { id: 'company', name: 'Hammer', code: 'HAM', type: 'company', parentId: '', active: true },
      { id: 'dept', name: 'Operações', code: 'OPS', type: 'department', parentId: 'company', active: true },
      { id: 'other', name: 'Comercial', code: 'COM', type: 'department', parentId: 'company', active: true },
    ]
    const user: Pick<User, 'id' | 'active' | 'organizationId' | 'profileIds'> = {
      id: 'u1',
      active: true,
      organizationId: 'dept',
      profileIds: ['viewer'],
    }
    const basePolicy = {
      enabled: true,
      content: 'Texto completo do termo de privacidade e tratamento de dados pessoais.',
    }

    expect(userRequiresLgpd({ ...basePolicy, targetMode: 'all', targetIds: [] }, user, org)).toBe(true)
    expect(userRequiresLgpd({ ...basePolicy, targetMode: 'profiles', targetIds: ['viewer'] }, user, org)).toBe(true)
    expect(userRequiresLgpd({ ...basePolicy, targetMode: 'profiles', targetIds: ['admin'] }, user, org)).toBe(false)
    expect(userRequiresLgpd({ ...basePolicy, targetMode: 'units', targetIds: ['company'] }, user, org)).toBe(true)
    expect(userRequiresLgpd({ ...basePolicy, targetMode: 'units', targetIds: ['other'] }, user, org)).toBe(false)
    expect(userRequiresLgpd({ ...basePolicy, targetMode: 'users', targetIds: ['u1'] }, user, org)).toBe(true)
    expect(userRequiresLgpd({ ...basePolicy, targetMode: 'users', targetIds: ['u2'] }, user, org)).toBe(false)
  })
})
