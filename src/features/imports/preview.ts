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

/** Origem vazia, antes de o usuário abrir um arquivo. */
export const emptyImportSource: ImportSource = {
  id: 'none', label: 'Nenhum arquivo', detail: '', columns: [], rows: [], destinationCodes: [],
  defaultMapping: { code: '', name: '', description: '' },
}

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
      const note = destination.has(code) ? 'Código já cadastrado no destino.' : 'Código repetido na origem.'
      return { ...row, status: 'duplicate', note }
    }
    seen.add(code)
    summary.valid += 1
    return { ...row, status: 'valid' }
  })
  return { rows, summary }
}
