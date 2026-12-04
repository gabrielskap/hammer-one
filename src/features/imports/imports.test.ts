import { describe, expect, it } from 'vitest'
import { importHistoryStorageKey, readImportHistory, recordImportSimulation } from '../../api/import-history'
import { importSources, previewImport } from './preview'

describe('simulação de importação', () => {
  it('contabiliza linhas válidas, duplicadas na origem e no destino e campos obrigatórios vazios', () => {
    const source = importSources[0]
    const result = previewImport(source, source.defaultMapping)
    expect(result.summary).toEqual({ valid: 2, duplicate: 2, invalid: 1 })
    expect(result.rows[2]).toMatchObject({ status: 'duplicate', note: 'Código repetido na origem.' })
    expect(result.rows[3]).toMatchObject({ status: 'duplicate', note: 'Código presente no destino fictício.' })
    expect(result.rows[4]).toMatchObject({ status: 'invalid', note: expect.stringContaining('Nome') })
  })

  it('permite ignorar um campo opcional e rejeita mapeamentos inválidos', () => {
    const source = importSources[1]
    const mapping = source.defaultMapping
    expect(previewImport(source, { ...mapping, description: '' }).rows[0].values.description).toBe('')
    expect(() => previewImport(source, { ...mapping, code: '' })).toThrow('Selecione uma coluna de origem para código.')
    expect(() => previewImport(source, { ...mapping, code: 'desconhecido' })).toThrow('Selecione apenas colunas')
    expect(() => previewImport(source, { ...mapping, description: mapping.name })).toThrow('Use cada coluna de origem em apenas um campo')
  })

  it('registra apenas metadados da simulação e recupera o histórico local', async () => {
    const values = new Map<string, string>([[importHistoryStorageKey, '{registro incompleto']])
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    }
    expect(readImportHistory(storage)).toEqual([])

    const summary = { valid: 2, duplicate: 1, invalid: 1 }
    await recordImportSimulation(storage, { sourceLabel: 'Origem A', actorName: 'Conta demo', summary })
    await recordImportSimulation(storage, { sourceLabel: 'Origem B', actorName: 'Conta demo', summary })
    expect(readImportHistory(storage)).toEqual([
      { id: expect.any(String), createdAt: expect.any(String), sourceLabel: 'Origem B', actorName: 'Conta demo', summary },
      { id: expect.any(String), createdAt: expect.any(String), sourceLabel: 'Origem A', actorName: 'Conta demo', summary },
    ])
  })
})
