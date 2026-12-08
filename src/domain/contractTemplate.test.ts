import { describe, expect, it } from 'vitest'
import { renderTemplate, templateInputSchema, templateVariables } from './contracts'
import {
  blankTemplate, documentHtml, ordinal, paragraphPieces, parseTemplate, renumberClauses, serializeTemplate, starterTemplate, templateIssues,
  toVariableName,
} from './contractTemplate'

const strip = <T extends { id: string }>(items: T[]) => items.map(({ id: _id, ...rest }) => rest)

describe('modelo estruturado de contrato', () => {
  it('ida e volta entre a estrutura e o texto guardado', () => {
    const draft = starterTemplate('service')
    const back = parseTemplate(serializeTemplate(draft))
    expect(back.title).toBe(draft.title)
    expect(back.preamble).toBe(draft.preamble)
    expect(back.closing).toBe(draft.closing)
    expect(back.numbered).toBe(true)
    expect(strip(back.clauses)).toEqual(strip(draft.clauses))
    expect(strip(back.signatures)).toEqual(strip(draft.signatures))
  })

  it('numera as cláusulas por extenso e lê o título de volta', () => {
    expect(ordinal(1)).toBe('PRIMEIRA')
    expect(ordinal(12)).toBe('DÉCIMA SEGUNDA')
    expect(ordinal(20)).toBe('VIGÉSIMA')
    const body = serializeTemplate({ ...blankTemplate('other'), preamble: 'Partes.', clauses: [{ id: 'a', title: 'Do objeto', text: '1.1 Texto.' }] })
    expect(body).toContain('## CLÁUSULA PRIMEIRA – Do objeto')
    expect(parseTemplate(body).clauses[0].title).toBe('Do objeto')
  })

  it('mantém cabeçalhos livres quando a numeração automática está desligada', () => {
    const draft = { ...blankTemplate('other'), numbered: false, clauses: [{ id: 'a', title: 'Primeiro ponto', text: 'Texto.' }, { id: 'b', title: 'CLÁUSULA NONA – Fim', text: 'Fim.' }] }
    const back = parseTemplate(serializeTemplate(draft))
    expect(back.numbered).toBe(false)
    expect(back.clauses.map(item => item.title)).toEqual(['Primeiro ponto', 'CLÁUSULA NONA – Fim'])
  })

  it('lê um texto antigo, sem marcação, como preâmbulo', () => {
    const back = parseTemplate('Contrato entre {{a}} e {{b}}.\nSegunda linha.')
    expect(back.title).toBe('')
    expect(back.preamble).toBe('Contrato entre {{a}} e {{b}}.\nSegunda linha.')
    expect(back.clauses).toEqual([])
  })

  it('o texto da estrutura base passa na validação do servidor e preenche', () => {
    const body = serializeTemplate(starterTemplate('supply'))
    expect(templateInputSchema.safeParse({ name: 'Fornecimento', kind: 'supply', body }).success).toBe(true)
    const values = Object.fromEntries(templateVariables(body).map(name => [name, 'X']))
    expect(renderTemplate(body, values)).not.toContain('{{')
  })

  it('quebra parágrafos em negrito, variáveis e numeração', () => {
    expect(paragraphPieces('1.2 Valor de **{{valor_total}}** à vista.')).toEqual({ item: false, pieces: [
      { kind: 'text', text: '1.2 ', bold: true },
      { kind: 'text', text: 'Valor de ', bold: false },
      { kind: 'variable', name: 'valor_total', bold: true },
      { kind: 'text', text: ' à vista.', bold: false },
    ] })
    expect(paragraphPieces('(ii) item').item).toBe(true)
  })

  it('renumera os itens das cláusulas pela posição', () => {
    const clauses = renumberClauses([{ id: 'a', title: '', text: '3.1 Um.\n3.2 Dois.' }, { id: 'b', title: '', text: 'N.1 Novo.' }])
    expect(clauses.map(item => item.text)).toEqual(['1.1 Um.\n1.2 Dois.', '2.1 Novo.'])
    expect(renumberClauses([{ id: 'a', title: '', text: '1.1 Um.\n4.2 Outro.' }])[0].text).toBe('1.1 Um.\n4.2 Outro.')
  })

  it('aponta o que falta e gera nomes de variável válidos', () => {
    expect(templateIssues('', blankTemplate('service'))).toHaveLength(3)
    expect(templateIssues('Modelo', starterTemplate('service'))).toEqual([])
    expect(toVariableName('Nº do pedido')).toBe('n_do_pedido')
    expect(toVariableName('123')).toBe('')
  })

  it('imprime com escape e linha em branco para o que não foi preenchido', () => {
    const html = documentHtml('# Título <x>\nTexto de {{nome}}.', 'Doc')
    expect(html).toContain('<h1>Título &lt;x&gt;</h1>')
    expect(html).toContain('Texto de ________________.')
  })
})
