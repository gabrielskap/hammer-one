import { describe, expect, it } from 'vitest'
import { userAccess } from '../domain/access'
import { workRecordFields, type WorkRecordInput } from '../domain/model'
import { canReadWorkRecord } from '../domain/work-records'
import { createMockApi, storageKey } from './mock'
import { seed } from './fixtures'

function workspace(initial?: unknown) {
  const storage = new Map<string, string>()
  if (initial) storage.set(storageKey, JSON.stringify(initial))
  return createMockApi({
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => { storage.set(key, value) },
    removeItem: key => { storage.delete(key) },
  }, 0)
}

const cost: WorkRecordInput = {
  book: 'projetos.custos', projectId: 'project-01', title: 'Material fictício adicional', kind: 'Material',
  ownerId: 'nina', date: '2026-12-17', reference: 'Exemplo', number: '109,90', status: 'draft', detail: '',
}

describe('versão e arquivamento de registros', () => {
  it('recusa a gravação sobre uma versão desatualizada e arquiva com trilha de auditoria', async () => {
    const api = workspace()
    await api.saveWorkRecord('lucas', cost)
    const first = (await api.getState()).workRecords.find(row => row.title === cost.title)!
    await new Promise(resolve => setTimeout(resolve, 2))
    await api.saveWorkRecord('lucas', { ...cost, reference: 'Primeira edição' }, first.id, first.updatedAt)
    await expect(api.saveWorkRecord('lucas', { ...cost, reference: 'Edição concorrente' }, first.id, first.updatedAt))
      .rejects.toThrow(/Outra pessoa alterou/)
    const current = (await api.getState()).workRecords.find(row => row.id === first.id)!
    expect(current.reference).toBe('Primeira edição')

    await expect(api.archiveWorkRecord('nina', current)).rejects.toThrow()
    await api.archiveWorkRecord('lucas', current)
    const state = await api.getState()
    expect(state.workRecords.some(row => row.id === first.id)).toBe(false)
    expect(state.activity[0]).toMatchObject({ title: 'Registro arquivado' })
  })

  it('arquiva tarefas do projeto apenas com permissão de edição', async () => {
    const api = workspace()
    const task = (await api.getState()).projectTasks[0]
    await expect(api.archiveProjectTask('nina', task.projectId, task.id)).rejects.toThrow()
    await api.archiveProjectTask('lucas', task.projectId, task.id)
    expect((await api.getState()).projectTasks.some(item => item.id === task.id)).toBe(false)
  })
})

describe('registros de operação e projeto', () => {
  it('valida exemplos iniciais, cria registro decimal e preserva o vínculo original', async () => {
    expect(seed.workRecords.every(record => workRecordFields.safeParse(record).success)).toBe(true)
    const api = workspace()
    await api.saveWorkRecord('lucas', cost)
    const saved = (await api.getState()).workRecords.find(row => row.title === cost.title)!
    expect(saved).toMatchObject({ book: cost.book, projectId: cost.projectId, number: '109.90' })
    await expect(api.saveWorkRecord('lucas', { ...cost, book: 'financeiro', kind: 'Conta a pagar', projectId: '' }, saved.id)).rejects.toThrow(/vínculo/)
    await expect(api.saveWorkRecord('lucas', { ...cost, number: '10.009' })).rejects.toThrow()
    await expect(api.saveWorkRecord('nina', cost)).rejects.toThrow(/perfil/)
    expect((await api.getState()).workRecords.filter(row => row.title === cost.title)).toHaveLength(1)
  })

  it('mostra comunicados publicados ao leitor e impede novos registros em projetos arquivados', async () => {
    const api = workspace()
    const news = {
      ...cost, book: 'conhecimento' as const, projectId: '', kind: 'Comunicado',
      number: '', title: 'Comunicado de teste', detail: 'Conteúdo fictício',
    }
    await api.saveWorkRecord('lucas', news)
    const draft = await api.getState()
    const viewerCan = (resource: string, action: 'read' | 'create' | 'update', target = {}) =>
      userAccess(draft, draft.users.find(user => user.id === 'nina')!, { resource, action, target })
    const row = draft.workRecords[0]
    expect(canReadWorkRecord(draft, viewerCan, row)).toBe(false)
    await api.saveWorkRecord('lucas', { ...news, status: 'tracking' }, row.id)
    const published = await api.getState()
    expect(canReadWorkRecord(published, viewerCan, published.workRecords[0])).toBe(true)
    await api.setUnitActive('lucas', 'project-01', false)
    await expect(api.saveWorkRecord('lucas', cost)).rejects.toThrow(/arquivados/)
  })

  it('migra a versão de projetos e preserva tarefas e preferências locais', async () => {
    const previous = { ...structuredClone(seed), version: 3, workRecords: undefined }
    previous.projectTasks[0].title = 'Tarefa alterada antes da atualização'
    previous.settings.enabledAreas = previous.settings.enabledAreas.filter(id => id !== 'financeiro')
    const api = workspace(previous)
    const state = await api.getState()
    expect(state.version).toBe(4)
    expect(state.projectTasks).toEqual(previous.projectTasks)
    expect(state.settings).toEqual(previous.settings)
    expect(state.workRecords).toHaveLength(seed.workRecords.length)
    await expect(api.saveWorkRecord('lucas', { ...cost, book: 'financeiro', kind: 'Conta a pagar', projectId: '' })).rejects.toThrow(/desativado/)
  })

  it('aplica o escopo departamental aos lançamentos financeiros', async () => {
    const state = await workspace().getState()
    const marina = state.users.find(user => user.id === 'marina')!
    const can = (resource: string, action: 'read' | 'update', target = {}) => userAccess(state, marina, { resource, action, target })
    const finance = state.workRecords.find(row => row.book === 'financeiro')!
    expect(canReadWorkRecord(state, can, finance)).toBe(true)
    expect(canReadWorkRecord(state, can, { ...finance, ownerId: 'lucas' })).toBe(false)
  })
})
