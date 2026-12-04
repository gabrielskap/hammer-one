import { describe, expect, it } from 'vitest'
import { seed } from '../api/fixtures'
import { activeDate, evaluateAccess, orgAttributes, subjectAttributes } from './access'
import type { AccessRequest } from './access'
import type { Profile } from './model'

const today = '2026-12-03'
const finance = seed.profiles.find(profile => profile.id === 'finance')!
const user = seed.users.find(person => person.id === 'marina')!
const subject = subjectAttributes(user, seed.org)
const baseRequest: AccessRequest = { resource: 'financeiro.lancamentos', action: 'read', target: { department: 'finance' } }

describe('política RBAC e ABAC de demonstração', () => {
  it('deriva atributos da hierarquia', () => {
    expect(orgAttributes('project-01', seed.org)).toEqual({
      project: 'project-01', team: 'team-01', department: 'operations', branch: 'sao-paulo', company: 'hammer',
      unit: 'project-01', unitPath: ['project-01', 'team-01', 'operations', 'sao-paulo', 'hammer'],
    })
  })

  it('aplica o escopo de unidade ao próprio nó e aos descendentes', () => {
    const profile: Profile = { ...finance, grants: [{
      resource: 'projetos', actions: ['read'], scope: [{ dimension: 'unit', mode: 'subject' }], expiresOn: '',
    }] }
    const check = (targetId: string) => evaluateAccess([profile],
      { resource: 'projetos', action: 'read', target: orgAttributes(targetId, seed.org) },
      orgAttributes('operations', seed.org), today).allowed
    expect(check('operations')).toBe(true)
    expect(check('project-01')).toBe(true)
    expect(check('finance')).toBe(false)
    expect(check('sao-paulo')).toBe(false)
  })

  it('nega acesso sem regra, sem atributo correspondente ou com conta inativa', () => {
    expect(evaluateAccess([], baseRequest, subject, today).allowed).toBe(false)
    expect(evaluateAccess([finance], { ...baseRequest, target: {} }, subject, today).allowed).toBe(false)
    expect(evaluateAccess([finance], baseRequest, subject, today, false).allowed).toBe(false)
    expect(evaluateAccess([{ ...finance, active: false }], baseRequest, subject, today).allowed).toBe(false)
  })

  it('combina perfis ativos e valida todos os atributos e o prazo inclusivo', () => {
    const restrictive: Profile = { ...finance, id: 'test', grants: [{
      resource: 'financeiro.lancamentos',
      actions: ['read'],
      expiresOn: today,
      scope: [{ dimension: 'department', mode: 'subject' }, { dimension: 'company', mode: 'value', value: 'hammer' }],
    }] }
    const request = { ...baseRequest, target: { department: 'finance', company: 'hammer' } }
    expect(evaluateAccess([restrictive], request, subject, today).allowed).toBe(true)
    expect(evaluateAccess([restrictive], baseRequest, subject, today).allowed).toBe(false)
    expect(evaluateAccess([restrictive], request, subject, '2026-12-04').allowed).toBe(false)
    expect(evaluateAccess([restrictive, finance], baseRequest, subject, '2026-12-04').matched).toEqual([finance.name])
  })

  it('bloqueia autoaprovação mesmo com permissão global', () => {
    const admin = seed.profiles[0]
    expect(evaluateAccess([admin], { resource: 'approvals', action: 'approve', target: { owner: 'marina' } }, subject, today).allowed).toBe(false)
    expect(evaluateAccess([admin], { resource: 'approvals', action: 'approve', target: { owner: 'nina' } }, subject, today).allowed).toBe(true)
  })

  it('usa o dia civil do fuso configurado', () => {
    const instant = new Date('2026-12-03T01:20:00Z')
    expect(activeDate('America/Sao_Paulo', instant)).toBe('2026-12-02')
    expect(activeDate('UTC', instant)).toBe('2026-12-03')
  })
})
