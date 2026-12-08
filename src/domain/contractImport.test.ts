import { describe, expect, it } from 'vitest'
import { templateInputSchema, templateVariables } from './contracts'
import { importContract, renameVariable, sentenceCase, structureFromLines, type SourceLine } from './contractImport'
import { serializeTemplate } from './contractTemplate'

/** Contrato fictício como sai de um PDF: linhas quebradas, rodapé repetido, assinaturas lado a lado. */
const pdf: SourceLine[] = [
  { text: 'ACME SERVIÇOS LTDA', page: 1, edge: 'top' },
  { text: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE', page: 1 },
  { text: 'MANUTENÇÃO PREDIAL', page: 1 },
  { text: 'Pelo presente instrumento particular, de um lado:', page: 1, gap: true },
  { text: '(I) João da Silva, brasileiro, inscrito no CPF sob nº 123.456.789-09, residente e domiciliado na Rua das', page: 1 },
  { text: 'Flores, 100, Centro, Curitiba/PR, CEP 80000-000, doravante denominado simplesmente “Contratante”;', page: 1 },
  { text: '(II) Beta Engenharia Ltda, inscrita no CNPJ sob nº 11.222.333/0001-81, com sede na Av. Brasil, 2000, São', page: 1 },
  { text: 'Paulo/SP, neste ato representada por Maria Souza, doravante denominada simplesmente “Contratada”.', page: 1 },
  { text: 'CLÁUSULA PRIMEIRA – DO OBJETO', page: 1, gap: true },
  { text: '1.1 A Contratada prestará serviços de manutenção predial ao Contratante, con-', page: 1 },
  { text: 'forme o Anexo I.', page: 1 },
  { text: 'Página 1 de 2', page: 1, edge: 'bottom' },
  { text: 'ACME SERVIÇOS LTDA', page: 2, edge: 'top' },
  { text: 'CLÁUSULA SEGUNDA', page: 2, gap: true },
  { text: 'DO PREÇO', page: 2 },
  { text: '2.1 O Contratante pagará R$ 12.000,00 (doze mil reais) em 12 parcelas.', page: 2 },
  { text: 'PARÁGRAFO ÚNICO. O atraso gera multa de 2%.', page: 2 },
  { text: 'CLÁUSULA TERCEIRA – DO FORO', page: 2, gap: true },
  { text: '3.1 Fica eleito o foro da comarca de Curitiba para dirimir dúvidas.', page: 2 },
  { text: 'E, por estarem assim justas e contratadas, as Partes assinam o presente.', page: 2, gap: true },
  { text: 'Curitiba, 10 de março de 2026.', page: 2 },
  { text: '______________________\t______________________', page: 2, gap: true },
  { text: 'João da Silva\tBeta Engenharia Ltda', page: 2 },
  { text: 'CONTRATANTE\tCONTRATADA', page: 2 },
  { text: 'Página 2 de 2', page: 2, edge: 'bottom' },
]

describe('importação de contrato de exemplo', () => {
  it('separa título, preâmbulo, cláusulas, encerramento e assinaturas', () => {
    const { draft, warnings } = structureFromLines(pdf)
    expect(warnings).toEqual([])
    expect(draft.title).toBe('CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE MANUTENÇÃO PREDIAL')
    expect(draft.preamble.split('\n')).toHaveLength(3)
    expect(draft.preamble).toContain('residente e domiciliado na Rua das Flores, 100')
    expect(draft.numbered).toBe(true)
    expect(draft.clauses.map(item => item.title)).toEqual(['Do objeto', 'Do preço', 'Do foro'])
    expect(draft.clauses[0].text).toBe('1.1 A Contratada prestará serviços de manutenção predial ao Contratante, conforme o Anexo I.')
    expect(draft.clauses[1].text).toContain('**PARÁGRAFO ÚNICO.** O atraso')
    expect(draft.closing.split('\n')).toEqual(['E, por estarem assim justas e contratadas, as Partes assinam o presente.', 'Curitiba, 10 de março de 2026.'])
    expect(draft.signatures.map(({ name, role }) => ({ name, role }))).toEqual([
      { name: 'João da Silva', role: 'CONTRATANTE' }, { name: 'Beta Engenharia Ltda', role: 'CONTRATADA' },
    ])
    expect(JSON.stringify(draft)).not.toMatch(/Página|ACME/)
  })

  it('troca os dados por campos e guarda os valores para a pré-visualização', () => {
    const result = importContract(pdf, { variables: true })
    const body = serializeTemplate(result.draft)
    expect(result.kind).toBe('service')
    expect(templateInputSchema.safeParse({ name: 'Importado', kind: result.kind, body }).success).toBe(true)
    expect(result.samples).toMatchObject({
      contratante_nome: '(I) João da Silva'.slice(4), contratante_documento: '123.456.789-09', contratante_cep: '80000-000',
      contratada_nome: 'Beta Engenharia Ltda', contratada_cnpj: '11.222.333/0001-81', contratada_representante: 'Maria Souza',
      valor_total: 'R$ 12.000,00', valor_extenso: 'doze mil reais', foro_comarca: 'Curitiba', data_assinatura: '10 de março de 2026', cidade: 'Curitiba',
    })
    expect(result.samples.contratante_endereco).toBe('Rua das Flores, 100, Centro, Curitiba/PR')
    expect(body).not.toMatch(/João|123\.456|12\.000/)
    expect(result.draft.signatures.map(item => item.name)).toEqual(['{{contratante_nome}}', '{{contratada_nome}}'])
    for (const name of templateVariables(body)) expect(result.samples).toHaveProperty(name)
  })

  it('mantém os dados quando a troca está desligada e transforma lacunas em campos', () => {
    expect(importContract(pdf, { variables: false }).variables).toEqual([])
    const blank = importContract([
      { text: 'CONTRATO DE FORNECIMENTO', complete: true },
      { text: 'Contratante: ____________, CPF ____________.', complete: true },
      { text: '1. DO OBJETO', complete: true, bold: true },
      { text: 'Fornecimento de materiais.', complete: true },
    ], { variables: true })
    expect(blank.kind).toBe('supply')
    expect(blank.draft.numbered).toBe(false)
    expect(blank.draft.clauses[0].title).toBe('1. DO OBJETO')
    expect(blank.draft.preamble).toBe('Contratante: {{campo}}, CPF {{campo_2}}.')
  })

  it('não confunde o título em negrito do Word com uma cláusula', () => {
    const { draft } = structureFromLines([
      { text: 'CONTRATO DE CONSULTORIA', complete: true, bold: true, heading: true },
      { text: 'Pelo presente instrumento, as partes acordam:', complete: true },
      { text: 'CLÁUSULA PRIMEIRA – DO OBJETO', complete: true, bold: true },
      { text: '1.1 Consultoria.', complete: true },
    ])
    expect(draft.title).toBe('CONTRATO DE CONSULTORIA')
    expect(draft.preamble).toBe('Pelo presente instrumento, as partes acordam:')
    expect(draft.clauses.map(item => item.title)).toEqual(['Do objeto'])
  })

  it('avisa quando não acha cláusulas e renomeia campos em todo o modelo', () => {
    const { draft, warnings } = structureFromLines([{ text: 'Um texto qualquer sem estrutura.', complete: true }])
    expect(warnings).toHaveLength(2)
    expect(draft.preamble).toBe('Um texto qualquer sem estrutura.')
    const renamed = renameVariable({ ...draft, preamble: 'A {{campo}} e {{ campo }}.', signatures: [{ id: 'a', name: '{{campo}}', role: 'X' }] }, 'campo', 'contratante_nome')
    expect(renamed.preamble).toBe('A {{contratante_nome}} e {{contratante_nome}}.')
    expect(renamed.signatures[0].name).toBe('{{contratante_nome}}')
    expect(sentenceCase('DO PREÇO E DO PAGAMENTO')).toBe('Do preço e do pagamento')
  })
})
