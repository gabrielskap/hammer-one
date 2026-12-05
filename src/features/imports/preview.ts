import { validImportRow, type ImportLimits } from '../../domain/imports'

export type ImportField = 'code' | 'name' | 'description'
export type ImportMapping = Record<ImportField, string>
type ImportSampleRow = Record<string, string>

export const importFields: { id: ImportField; label: string; required: boolean }[] = [
  { id: 'code', label: 'Código', required: true },
  { id: 'name', label: 'Nome', required: true },
  { id: 'description', label: 'Descrição', required: false },
]

export type ImportSource = {
  id: string
  label: string
  detail: string
  columns: string[]
  defaultMapping: ImportMapping
  rows: ImportSampleRow[]
  destinationCodes: string[]
}

export const importSources: ImportSource[] = [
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

export const importStatuses = {
  valid: 'Válida',
  duplicate: 'Duplicada',
  invalid: 'Inválida',
} as const

export type ImportStatus = keyof typeof importStatuses
type ImportRow = {
  number: number
  values: ImportMapping
  status: ImportStatus
  note?: string
}

export type ImportSummary = Record<ImportStatus, number>
export type ImportPreview = {
  rows: ImportRow[]
  summary: ImportSummary
}

function validateMapping(source: ImportSource, mapping: ImportMapping) {
  const used = new Set<string>()
  for (const field of importFields) {
    const column = mapping[field.id]
    if (!column && field.required) throw new Error(`Selecione uma coluna de origem para ${field.label.toLowerCase()}.`)
    if (!column) continue
    if (!source.columns.includes(column)) throw new Error('Selecione apenas colunas da origem escolhida.')
    if (used.has(column)) throw new Error('Use cada coluna de origem em apenas um campo de destino.')
    used.add(column)
  }
}

function normalizeCode(code: string) {
  return code.trim().toUpperCase()
}

function readCell(row: ImportSampleRow, column: string) {
  return Object.hasOwn(row, column) ? row[column].trim() : ''
}

export function previewImport(source: ImportSource, mapping: ImportMapping, limits?: ImportLimits): ImportPreview {
  validateMapping(source, mapping)
  const summary: ImportSummary = { valid: 0, duplicate: 0, invalid: 0 }
  const destination = new Set(source.destinationCodes.map(normalizeCode))
  const seen = new Set<string>()
  const rows = source.rows.map((record, index): ImportRow => {
    const values = {
      code: readCell(record, mapping.code),
      name: readCell(record, mapping.name),
      description: readCell(record, mapping.description),
    }
    const code = normalizeCode(values.code)
    const missing = importFields.filter(field => field.required && !values[field.id]).map(field => field.label)
    const row = { number: index + 1, values }
    if (missing.length) {
      summary.invalid += 1
      return { ...row, status: 'invalid', note: `Campos obrigatórios vazios (${missing.join(', ')}).` }
    }
    if (limits && !validImportRow(values, limits)) {
      summary.invalid += 1
      return { ...row, status: 'invalid', note: 'Campo fora do tamanho permitido neste destino.' }
    }
    if (destination.has(code) || seen.has(code)) {
      summary.duplicate += 1
      const note = destination.has(code) ? limits ? 'Código já cadastrado no destino.' : 'Código presente no destino fictício.' : 'Código repetido na origem.'
      return { ...row, status: 'duplicate', note }
    }
    seen.add(code)
    summary.valid += 1
    return { ...row, status: 'valid' }
  })
  return { rows, summary }
}
