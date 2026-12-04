import { expect, it } from 'vitest'
import { parseLocalImport } from './local-source'
import { previewImport } from './preview'

it('lê CSV em UTF-8 com BOM, delimitador, aspas e quebras de linha', () => {
  const input = '\uFEFFCOD;NOME;OBS\r\n"D-1";"Nova; unidade";"Texto ""entre aspas""\nsegunda linha"\r\n"HZT";"Destino";""\r\n'
  const source = parseLocalImport(input, 'csv', ';', ['HZT'])
  const result = previewImport(source, { code: 'COD', name: 'NOME', description: 'OBS' })
  expect(result.summary).toEqual({ valid: 1, duplicate: 1, invalid: 0 })
  expect(result.rows[0].values.description).toBe('Texto "entre aspas"\nsegunda linha')
})

it('lê campos esparsos do JSON e rejeita estruturas aninhadas ou cabeçalhos repetidos', () => {
  const source = parseLocalImport('[{"toString":"A","Nome":"Item 1"},{"Nome":"Item 2"}]', 'json', ',', [])
  expect(previewImport(source, { code: 'toString', name: 'Nome', description: '' }).summary.invalid).toBe(1)
  expect(() => parseLocalImport('[{"a":{"b":1},"c":2}]', 'json', ',', [])).toThrow(/valores simples/)
  expect(() => parseLocalImport('a;a\n1;2', 'csv', ';', [])).toThrow(/repetidos/)
  expect(() => parseLocalImport('a;b\n1;"sem fechamento', 'csv', ';', [])).toThrow(/aspas abertas/)
})
