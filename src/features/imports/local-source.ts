import type { ImportSource } from './preview'

export type CsvDelimiter = ',' | ';' | '\t'
export const maxFileBytes = 1024 * 1024
const maxRows = 500
const maxColumns = 80

function csvRows(text: string, delimiter: CsvDelimiter) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let closed = false

  function appendCell() {
    row.push(cell)
    if (row.length > maxColumns) throw new Error('Use até 80 colunas na prévia.')
    cell = ''
    closed = false
  }
  function appendRow() {
    appendCell()
    if (row.some(value => value.trim())) rows.push(row)
    if (rows.length > maxRows + 1) throw new Error('Use até 500 registros na prévia.')
    row = []
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"'
        index++
      } else if (character === '"') {
        quoted = false
        closed = true
      } else cell += character
    } else if (character === delimiter) appendCell()
    else if (character === '\n' || character === '\r') {
      appendRow()
      if (character === '\r' && text[index + 1] === '\n') index++
    } else if (character === '"' && !cell && !closed) quoted = true
    else if (closed || character === '"') throw new Error('Confira a formatação das aspas no CSV.')
    else cell += character
  }

  if (quoted) throw new Error('O CSV contém um campo com aspas abertas.')
  appendRow()
  const columns = (rows.shift() ?? []).map(value => value.trim())
  if (rows.some(item => item.length !== columns.length)) throw new Error('As linhas devem ter as mesmas colunas do cabeçalho. Confira o separador.')
  return { columns, rows: rows.map(item => Object.fromEntries(columns.map((column, index) => [column, item[index]]))) }
}

function jsonRows(text: string) {
  let content: unknown
  try { content = JSON.parse(text) as unknown } catch { throw new Error('Confira se o JSON está bem formatado.') }
  if (!Array.isArray(content) || content.length > maxRows ||
    content.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new Error('Use um JSON com uma lista de até 500 objetos simples.')
  }
  const objects = content as Record<string, unknown>[]
  const columns = [...new Set(objects.flatMap(row => Object.keys(row)))]
  const rows = objects.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => {
    if (value !== null && typeof value === 'object') throw new Error('Use valores simples nas colunas do JSON.')
    return [key, value == null ? '' : String(value)]
  })))
  return { columns, rows }
}

export function parseLocalImport(text: string, format: 'csv' | 'json', delimiter: CsvDelimiter, destinationCodes: string[]): ImportSource {
  const input = text.replace(/^\uFEFF/, '')
  const { columns, rows } = format === 'csv' ? csvRows(input, delimiter) : jsonRows(input)
  if (columns.length < 2 || columns.length > maxColumns || columns.some(column => !column) || new Set(columns).size !== columns.length) {
    throw new Error('Informe de 2 a 80 colunas identificadas e sem nomes repetidos.')
  }
  if (!rows.length) throw new Error('Inclua ao menos um registro no arquivo.')
  return {
    id: 'local-file', label: format === 'csv' ? 'Arquivo CSV local' : 'Arquivo JSON local',
    detail: 'Prévia no navegador', columns, rows, destinationCodes,
    defaultMapping: { code: '', name: '', description: '' },
  }
}
