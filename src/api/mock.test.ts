import { describe, expect, it } from 'vitest'
import { createMockApi, storageKey } from './mock'

function fixture() {
  const values = new Map<string, string>()
  const api = createMockApi({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: key => { values.delete(key) },
  }, 0)
  return { api, values }
}

describe('API de demonstração', () => {
  it('salva usuários fictícios e impede e-mails repetidos sem gravar alterações parciais', async () => {
    const { api } = fixture()
    const input = { name: 'Pessoa Teste', email: 'novo@hammer.example', profileIds: ['viewer'], organizationId: 'operations' }
    await api.saveUser('lucas', input)
    await expect(api.saveUser('lucas', { ...input, email: ' NOVO@hammer.example ' })).rejects.toThrow()
    await expect(api.saveUser('lucas', { ...input, email: 'nome@empresa.com' })).rejects.toThrow()
    const state = await api.getState()
    expect(state.users.filter(user => user.email === input.email)).toHaveLength(1)
    expect(state.activity[0].title).toBe('Usuário cadastrado')
  })

  it('nega alterações da conta de consulta e autoaprovação', async () => {
    const { api } = fixture()
    await expect(api.setUserActive('nina', 'lucas', false)).rejects.toThrow()
    await expect(api.reviewApproval('lucas', 'req-102', 'approved')).rejects.toThrow()
    await api.reviewApproval('lucas', 'req-101', 'returned')
    await expect(api.reviewApproval('lucas', 'req-101', 'approved')).rejects.toThrow()
    expect((await api.getState()).approvals[0].status).toBe('returned')
  })

  it('rejeita ciclos, dependências ativas e regras de recurso inválidas', async () => {
    const { api } = fixture()
    await api.saveUnit('lucas', { name: 'Demo setor', code: 'QA', type: 'department', parentId: 'operations' })
    const child = (await api.getState()).org.find(item => item.code === 'QA')!
    await expect(api.saveUnit('lucas', { name: 'Operações', code: 'OPS', type: 'department', parentId: child.id }, 'operations')).rejects.toThrow(/ciclos/)
    await expect(api.setUnitActive('lucas', 'operations', false)).rejects.toThrow()
    await expect(api.saveProfile('lucas', { name: 'Teste', description: '', grants: [
      { resource: 'dashboard', actions: ['execute'], expiresOn: '', scope: [] },
    ] })).rejects.toThrow()
  })

  it('desativação preserva vínculos e reset restaura os dados de exemplo', async () => {
    const { api, values } = fixture()
    await api.setProfileActive('lucas', 'viewer', false)
    expect((await api.getState()).users.find(person => person.id === 'nina')?.profileIds).toEqual(['viewer'])
    await api.resetDemo()
    expect(values.has(storageKey)).toBe(false)
    expect((await api.getState()).profiles.find(profile => profile.id === 'viewer')?.active).toBe(true)
    values.set(storageKey, '{')
    expect((await api.getState()).users).toHaveLength(5)
  })
})
