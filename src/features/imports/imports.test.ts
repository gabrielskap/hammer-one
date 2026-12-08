import { describe, expect, it } from 'vitest'
import { previewImport, type ImportSource } from './preview'

// Origens de teste para a validação da prévia.
const importSources: ImportSource[] = [
  {
    id: 'unidades-csv',
    label: 'Unidades fictícias (CSV)',
    detail: 'Exemplo de uma planilha de unidades e centros de custo.',
    columns: ['codigo_unidade', 'nome_unidade', 'observacao'],
    defaultMapping: { code: 'codigo_unidade', name: 'nome_unidade', description: 'observacao' },
    rows: [
      { codigo_unidade: 'UNI-101', nome_unidade: 'Núcleo Primavera', observacao: 'Unidade demonstrativa' },
      { codigo_unidade: 'CC-150', nome_unidade: 'Apoio Regional', observacao: 'Centro de custo de exemplo' },
      { codigo_unidade: ' cc-150 ', nome_unidade: 'Apoio Regional II', observacao: 'Código repetido no exemplo' },
      { codigo_unidade: 'UNI-020', nome_unidade: 'Núcleo Horizonte', observacao: 'Outra unidade demonstrativa' },
      { codigo_unidade: 'UNI-251', nome_unidade: '', observacao: 'Linha com campo obrigatório vazio' },
    ],
    destinationCodes: ['UNI-020'],
  },
  {
    id: 'servicos-json',
    label: 'Serviços fictícios (JSON)',
    detail: 'Exemplo de um catálogo de serviços com campos em JSON.',
    columns: ['reference', 'title', 'summary'],
    defaultMapping: { code: 'reference', name: 'title', description: 'summary' },
    rows: [
      { reference: 'SERV-101', title: 'Inventário demonstrativo', summary: 'Serviço de exemplo' },
      { reference: 'SERV-005', title: 'Acompanhamento de chamados', summary: 'Serviço fictício já conhecido' },
      { reference: '', title: 'Organização documental', summary: 'Linha sem código de referência' },
      { reference: 'SERV-110', title: 'Revisão de materiais', summary: 'Serviço de exemplo' },
    ],
    destinationCodes: ['SERV-005'],
  },
]

describe('prévia de importação', () => {
  it('contabiliza linhas válidas, duplicadas na origem e no destino e campos obrigatórios vazios', () => {
    const source = importSources[0]
    const result = previewImport(source, source.defaultMapping)
    expect(result.summary).toEqual({ valid: 2, duplicate: 2, invalid: 1 })
    expect(result.rows[2]).toMatchObject({ status: 'duplicate', note: 'Código repetido na origem.' })
    expect(result.rows[3]).toMatchObject({ status: 'duplicate', note: 'Código já cadastrado no destino.' })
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

})
