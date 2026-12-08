import type { ContractKind } from './contracts'

/**
 * Estrutura de um modelo de contrato montado na tela de modelos.
 *
 * O servidor continua guardando um texto só (`body`), com as variáveis {{nome}}. A estrutura vai dentro dele em uma
 * marcação de linhas, para que o mesmo texto sirva para editar, pré-visualizar, emitir e imprimir:
 *
 *   # Título do documento
 *   preâmbulo (qualificação das partes), um parágrafo por linha
 *   ## CLÁUSULA PRIMEIRA – Do objeto      (ou só o título, sem numeração automática)
 *   texto da cláusula
 *   ::: encerramento
 *   local, data e fecho
 *   ::: assinaturas
 *   Nome | Papel
 *
 * Um texto antigo, sem marcação, é lido inteiro como preâmbulo.
 * Dentro dos parágrafos, `**texto**` sai em negrito e a numeração no começo da linha (1.1, (i), a)) também.
 */
export interface TemplateClause { id: string; title: string; text: string }
export interface TemplateSignature { id: string; name: string; role: string }
export interface TemplateDraft {
  title: string
  preamble: string
  clauses: TemplateClause[]
  /** Numera as cláusulas automaticamente: CLÁUSULA PRIMEIRA, SEGUNDA… */
  numbered: boolean
  closing: string
  signatures: TemplateSignature[]
}

const closingMark = '::: encerramento'
const signaturesMark = '::: assinaturas'
const dash = ' – '

let sequence = 0
export const newId = () => `p${Date.now().toString(36)}${(sequence++).toString(36)}`

const units = ['', 'PRIMEIRA', 'SEGUNDA', 'TERCEIRA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÉTIMA', 'OITAVA', 'NONA']
const tens = ['', 'DÉCIMA', 'VIGÉSIMA', 'TRIGÉSIMA', 'QUADRAGÉSIMA', 'QUINQUAGÉSIMA']

/** Ordinal feminino por extenso (1 a 59), como nas cláusulas: 12 → DÉCIMA SEGUNDA. */
export function ordinal(position: number) {
  const ten = Math.floor(position / 10), unit = position % 10
  return [tens[ten], units[unit]].filter(Boolean).join(' ')
}

export function clauseHeading(position: number, title: string, numbered: boolean) {
  if (!numbered) return title.trim()
  return `CLÁUSULA ${ordinal(position)}${title.trim() ? dash + title.trim() : ''}`
}

/** Monta o texto que o servidor guarda. */
export function serializeTemplate(draft: TemplateDraft) {
  const lines: string[] = []
  const block = (text: string) => text.replace(/\r/g, '').split('\n').map(line => line.trimEnd()).join('\n').trim()
  if (draft.title.trim()) lines.push(`# ${draft.title.trim()}`, '')
  if (block(draft.preamble)) lines.push(block(draft.preamble), '')
  draft.clauses.forEach((clause, index) => {
    lines.push(`## ${clauseHeading(index + 1, clause.title, draft.numbered) || `Cláusula ${index + 1}`}`)
    if (block(clause.text)) lines.push(block(clause.text))
    lines.push('')
  })
  if (block(draft.closing)) lines.push(closingMark, block(draft.closing), '')
  const signatures = draft.signatures.filter(item => item.name.trim() || item.role.trim())
  if (signatures.length) lines.push(signaturesMark, ...signatures.map(item => `${item.name.trim()} | ${item.role.trim()}`))
  return lines.join('\n').trim()
}

const ordinals = Array.from({ length: 59 }, (_, index) => ordinal(index + 1)).sort((a, b) => b.length - a.length)

function splitHeading(heading: string, position: number) {
  if (heading.startsWith('CLÁUSULA ')) {
    const rest = heading.slice('CLÁUSULA '.length)
    const found = ordinals.find(word => rest === word || rest.startsWith(word + dash) || rest.startsWith(word + ' - '))
    if (found) return { title: rest.slice(found.length).replace(/^\s*[–-]\s*/, ''), numbered: found === ordinal(position) }
  }
  return { title: heading, numbered: false }
}

/** Lê o texto guardado de volta na estrutura (inverso de `serializeTemplate`). */
export function parseTemplate(body: string): TemplateDraft {
  const draft: TemplateDraft = { title: '', preamble: '', clauses: [], numbered: true, closing: '', signatures: [] }
  const preamble: string[] = [], closing: string[] = []
  let section: 'preamble' | 'clause' | 'closing' | 'signatures' = 'preamble'
  let clause: { heading: string; title: string; lines: string[]; numbered: boolean } | undefined
  const clauses: NonNullable<typeof clause>[] = []
  for (const raw of body.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd()
    if (!draft.title && section === 'preamble' && !preamble.some(Boolean) && /^# /.test(line)) { draft.title = line.slice(2).trim(); continue }
    if (/^## /.test(line)) {
      section = 'clause'
      const heading = line.slice(3).trim()
      clause = { heading, ...splitHeading(heading, clauses.length + 1), lines: [] }
      clauses.push(clause)
      continue
    }
    if (line.trim() === closingMark) { section = 'closing'; continue }
    if (line.trim() === signaturesMark) { section = 'signatures'; continue }
    if (section === 'preamble') preamble.push(line)
    else if (section === 'clause') clause!.lines.push(line)
    else if (section === 'closing') closing.push(line)
    else if (line.trim()) {
      const [name, ...role] = line.split('|')
      draft.signatures.push({ id: newId(), name: name.trim(), role: role.join('|').trim() })
    }
  }
  const tidy = (lines: string[]) => lines.join('\n').trim()
  draft.preamble = tidy(preamble)
  draft.closing = tidy(closing)
  draft.numbered = clauses.length === 0 || clauses.every(item => item.numbered)
  // Sem numeração automática, o título é o cabeçalho inteiro, como foi escrito.
  draft.clauses = clauses.map(item => ({ id: newId(), title: draft.numbered ? item.title : item.heading, text: tidy(item.lines) }))
  return draft
}

/* ------------------------------------------------------------------ parágrafos --- */

export type Piece = { kind: 'text'; text: string; bold: boolean } | { kind: 'variable'; name: string; bold: boolean }
export interface Paragraph { pieces: Piece[]; item: boolean }

const leading = /^(\d+(?:\.\d+)*\.?|\([ivxlcdm]+\)|\([a-z]\)|[a-z]\)|[IVXLCDM]+\s*[–-])\s/
const tokens = /(\*\*|\{\{\s*[a-z][a-z0-9_]{0,39}\s*\}\})/g

/** Quebra um parágrafo em trechos: negrito, variáveis e numeração inicial em negrito. */
export function paragraphPieces(line: string): Paragraph {
  const pieces: Piece[] = []
  let bold = false
  const number = line.match(leading)
  const item = /^(\([ivxlcdm]+\)|\([a-z]\)|[a-z]\))\s/.test(line)
  let rest = line
  if (number) {
    pieces.push({ kind: 'text', text: number[0], bold: true })
    rest = line.slice(number[0].length)
  }
  for (const part of rest.split(tokens)) {
    if (!part) continue
    if (part === '**') { bold = !bold; continue }
    const variable = part.match(/^\{\{\s*([a-z][a-z0-9_]{0,39})\s*\}\}$/)
    if (variable) pieces.push({ kind: 'variable', name: variable[1], bold })
    else pieces.push({ kind: 'text', text: part, bold })
  }
  return { pieces, item }
}

export function paragraphs(text: string) {
  return text.split('\n').map(line => line.trim()).filter(Boolean).map(paragraphPieces)
}

/* -------------------------------------------------------------------- variáveis --- */

export interface VariableInfo { name: string; label: string; group: string; hint?: string }

/** Campos sugeridos na tela de modelos. Qualquer outro nome no formato {{nome}} também vale. */
export const variableCatalog: VariableInfo[] = [
  { group: 'Contratante', name: 'contratante_nome', label: 'Nome / razão social' },
  { group: 'Contratante', name: 'contratante_documento', label: 'CPF / CNPJ' },
  { group: 'Contratante', name: 'contratante_rg', label: 'RG' },
  { group: 'Contratante', name: 'contratante_nacionalidade', label: 'Nacionalidade' },
  { group: 'Contratante', name: 'contratante_endereco', label: 'Endereço completo' },
  { group: 'Contratante', name: 'contratante_cep', label: 'CEP' },
  { group: 'Contratante', name: 'contratante_email', label: 'E-mail' },
  { group: 'Contratante', name: 'contratante_telefone', label: 'Telefone' },
  { group: 'Contratante', name: 'contratante_representante', label: 'Representante legal' },
  { group: 'Contratada', name: 'contratada_nome', label: 'Razão social' },
  { group: 'Contratada', name: 'contratada_cnpj', label: 'CNPJ' },
  { group: 'Contratada', name: 'contratada_endereco', label: 'Endereço da sede' },
  { group: 'Contratada', name: 'contratada_representante', label: 'Representante legal' },
  { group: 'Contratada', name: 'contratada_representante_cpf', label: 'CPF do representante' },
  { group: 'Objeto e preço', name: 'objeto_descricao', label: 'Descrição do objeto' },
  { group: 'Objeto e preço', name: 'valor_total', label: 'Valor total' },
  { group: 'Objeto e preço', name: 'valor_extenso', label: 'Valor por extenso' },
  { group: 'Objeto e preço', name: 'forma_pagamento', label: 'Forma de pagamento' },
  { group: 'Objeto e preço', name: 'numero_parcelas', label: 'Número de parcelas' },
  { group: 'Objeto e preço', name: 'dia_vencimento', label: 'Dia de vencimento' },
  { group: 'Prazos e multas', name: 'data_inicio', label: 'Início da vigência' },
  { group: 'Prazos e multas', name: 'data_fim', label: 'Fim da vigência' },
  { group: 'Prazos e multas', name: 'prazo_execucao_dias', label: 'Prazo de execução (dias)' },
  { group: 'Prazos e multas', name: 'indice_reajuste', label: 'Índice de reajuste' },
  { group: 'Prazos e multas', name: 'multa_percentual', label: 'Multa (%)' },
  { group: 'Prazos e multas', name: 'aviso_previo_dias', label: 'Aviso prévio (dias)' },
  { group: 'Prazos e multas', name: 'prazo_garantia', label: 'Prazo de garantia' },
  { group: 'Foro e assinaturas', name: 'cidade', label: 'Cidade da assinatura' },
  { group: 'Foro e assinaturas', name: 'data_assinatura', label: 'Data da assinatura' },
  { group: 'Foro e assinaturas', name: 'foro_comarca', label: 'Comarca do foro' },
]

export const variableName = /^[a-z][a-z0-9_]{0,39}$/

/** Rótulo legível de uma variável: o do catálogo ou o próprio nome sem sublinhados. */
export function variableLabel(name: string) {
  const known = variableCatalog.find(item => item.name === name)
  if (known) return known.label
  const text = name.replaceAll('_', ' ')
  return text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1)
}

/** Converte o que a pessoa digitou em um nome de variável válido: "Nº do pedido" → "no_do_pedido". */
export function toVariableName(text: string) {
  const name = text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+/, '').replace(/_+$/, '').slice(0, 40)
  return variableName.test(name) ? name : ''
}

/* ---------------------------------------------------------------- modelo inicial --- */

export const kindTitles: Record<ContractKind, string> = {
  service: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS',
  supply: 'CONTRATO DE FORNECIMENTO',
  amendment: 'TERMO ADITIVO AO CONTRATO',
  other: 'CONTRATO',
}

const clause = (title: string, text: string): TemplateClause => ({ id: newId(), title, text })
const signature = (name: string, role: string): TemplateSignature => ({ id: newId(), name, role })

/** Estrutura de partida, genérica, para a pessoa adaptar. Não traz dados de empresa nenhuma. */
export function starterTemplate(kind: ContractKind): TemplateDraft {
  const amendment = kind === 'amendment'
  return {
    title: kindTitles[kind],
    numbered: true,
    preamble: [
      'Pelo presente instrumento particular, de um lado:',
      '**(I) {{contratante_nome}}**, inscrito(a) no CPF/CNPJ sob nº {{contratante_documento}}, com endereço em {{contratante_endereco}}, doravante denominado(a) simplesmente “Contratante”;',
      'E de outro lado,',
      '**(II) {{contratada_nome}}**, inscrita no CNPJ sob nº {{contratada_cnpj}}, com sede em {{contratada_endereco}}, neste ato representada por {{contratada_representante}}, doravante denominada simplesmente “Contratada” e, em conjunto com o Contratante, “Partes”.',
      amendment
        ? 'Resolvem as Partes celebrar o presente termo aditivo, que se regerá pelas cláusulas a seguir, permanecendo inalteradas as demais condições do contrato original.'
        : 'Resolvem as Partes celebrar o presente contrato, que se regerá pelas cláusulas e condições a seguir.',
    ].join('\n'),
    clauses: amendment ? [
      clause('Do objeto', '1.1 O presente termo aditivo tem por objeto {{objeto_descricao}}.'),
      clause('Das alterações', '2.1 Descreva aqui as alterações acordadas entre as Partes.'),
      clause('Da ratificação', '3.1 Ficam ratificadas todas as demais cláusulas e condições do contrato original que não conflitem com o presente termo.'),
    ] : [
      clause('Do objeto', '1.1 É objeto deste Contrato {{objeto_descricao}}, conforme as condições aqui estabelecidas.'),
      clause('Dos prazos', [
        '2.1 O presente Contrato vigora de {{data_inicio}} a {{data_fim}}.',
        '2.2 A Contratada executará o objeto em até {{prazo_execucao_dias}} dias, contados da assinatura deste instrumento.',
      ].join('\n')),
      clause('Do preço e da forma de pagamento', [
        '3.1 Pelo objeto deste Contrato, o Contratante pagará à Contratada o valor total de {{valor_total}} ({{valor_extenso}}).',
        '3.2 O pagamento será feito da seguinte forma: {{forma_pagamento}}.',
        '3.3 Os valores serão reajustados anualmente pelo índice {{indice_reajuste}}.',
      ].join('\n')),
      clause('Das obrigações das partes', [
        '4.1 São obrigações da Contratada:',
        '(i) executar o objeto com qualidade e dentro dos prazos acordados;',
        '(ii) manter o Contratante informado sobre o andamento dos trabalhos.',
        '4.2 São obrigações do Contratante:',
        '(i) efetuar os pagamentos nas datas acordadas;',
        '(ii) fornecer as informações e os acessos necessários à execução do objeto.',
      ].join('\n')),
      clause('Da rescisão', [
        '5.1 Qualquer das Partes poderá rescindir este Contrato mediante aviso prévio de {{aviso_previo_dias}} dias.',
        '5.2 O descumprimento de qualquer cláusula sujeita a Parte infratora à multa de {{multa_percentual}}% sobre o valor total do Contrato.',
      ].join('\n')),
      clause('Do foro', '6.1 Fica eleito o foro da comarca de {{foro_comarca}} para dirimir quaisquer dúvidas oriundas deste Contrato, com renúncia a qualquer outro, por mais privilegiado que seja.'),
    ],
    closing: [
      'E, por estarem assim justas e contratadas, as Partes assinam o presente instrumento em 2 (duas) vias de igual teor e forma, na presença das testemunhas abaixo.',
      '{{cidade}}, {{data_assinatura}}.',
    ].join('\n'),
    signatures: [
      signature('{{contratante_nome}}', 'CONTRATANTE'),
      signature('{{contratada_nome}}', 'CONTRATADA'),
      signature('', 'TESTEMUNHA'),
      signature('', 'TESTEMUNHA'),
    ],
  }
}

/** Cláusulas prontas para acrescentar ao modelo. `N` é trocado pelo número da cláusula. */
export const clauseLibrary: { title: string; text: string }[] = [
  { title: 'Da confidencialidade', text: [
    'N.1 As Partes se obrigam a manter sigilo sobre todas as informações a que tiverem acesso em razão deste Contrato, não as divulgando a terceiros sem autorização prévia e por escrito da outra Parte.',
    'N.2 A obrigação de sigilo permanece em vigor por 5 (cinco) anos após o término deste Contrato.',
  ].join('\n') },
  { title: 'Da proteção de dados pessoais', text: [
    'N.1 As Partes tratarão os dados pessoais envolvidos na execução deste Contrato em conformidade com a Lei nº 13.709/2018 (Lei Geral de Proteção de Dados Pessoais).',
    'N.2 Cada Parte responde pelos incidentes de segurança a que der causa e comunicará a outra Parte em até 48 (quarenta e oito) horas após tomar conhecimento de qualquer incidente.',
  ].join('\n') },
  { title: 'Das garantias', text: [
    'N.1 A Contratada garante os serviços executados pelo prazo de {{prazo_garantia}}, contado da entrega.',
    'N.2 A garantia não cobre danos decorrentes de mau uso, intervenção de terceiros ou caso fortuito e força maior.',
  ].join('\n') },
  { title: 'Do caso fortuito e da força maior', text:
    'N.1 Nenhuma das Partes será responsabilizada pelo descumprimento de suas obrigações quando decorrente de caso fortuito ou força maior, nos termos do art. 393 do Código Civil.' },
  { title: 'Da propriedade intelectual', text:
    'N.1 Os direitos de propriedade intelectual sobre os materiais produzidos em razão deste Contrato pertencerão ao Contratante após a quitação integral do preço.' },
  { title: 'Da comunicação entre as partes', text:
    'N.1 As comunicações relativas a este Contrato serão feitas por escrito, para o e-mail {{contratante_email}}, no caso do Contratante, e para o e-mail informado pela Contratada.' },
  { title: 'Das disposições gerais', text: [
    'N.1 A tolerância de uma Parte quanto ao descumprimento de qualquer obrigação pela outra não importará novação ou renúncia.',
    'N.2 Este Contrato obriga as Partes e seus sucessores a qualquer título.',
  ].join('\n') },
]

/**
 * Renumera os itens "1.1", "1.2"… de cada cláusula pela posição dela, depois de mover, remover ou acrescentar.
 * Só mexe na cláusula cujos itens usam todos o mesmo número (ou `N`), para não estragar uma numeração feita à mão.
 */
export function renumberClauses(clauses: TemplateClause[]) {
  return clauses.map((item, index) => {
    const prefixes = [...item.text.matchAll(/^(\d+|N)\.(?=\d)/gm)].map(match => match[1])
    if (!prefixes.length || new Set(prefixes).size > 1) return item
    return { ...item, text: item.text.replace(/^(\d+|N)\.(?=\d)/gm, `${index + 1}.`) }
  })
}

export function blankTemplate(kind: ContractKind): TemplateDraft {
  return { title: kindTitles[kind], numbered: true, preamble: '', clauses: [clause('', '')], closing: '', signatures: [] }
}

/** O que falta para o modelo poder ser salvo. */
export function templateIssues(name: string, draft: TemplateDraft) {
  const issues: string[] = []
  if (name.trim().length < 3) issues.push('Dê um nome ao modelo (mínimo de 3 letras).')
  if (!draft.title.trim()) issues.push('Informe o título do documento.')
  if (!draft.preamble.trim()) issues.push('Escreva o preâmbulo com a qualificação das partes.')
  if (!draft.clauses.some(item => item.text.trim())) issues.push('Escreva ao menos uma cláusula.')
  if (draft.clauses.some(item => !item.title.trim() && !draft.numbered)) issues.push('Sem numeração automática, toda cláusula precisa de título.')
  if (serializeTemplate(draft).length > 60_000) issues.push('O modelo passou do limite de 60 mil caracteres.')
  return issues
}

/* ------------------------------------------------------------------- impressão --- */

const escape = (text: string) => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!)

/** Troca as variáveis pelos valores informados; as que faltam viram uma linha em branco para preencher à mão. */
function fill(text: string, values: Record<string, string>) {
  return text.replace(/\{\{\s*([a-z][a-z0-9_]{0,39})\s*\}\}/g, (_, name: string) => values[name]?.trim() || '________________')
}

function paragraphHtml(paragraph: Paragraph, values: Record<string, string>) {
  const inner = paragraph.pieces.map(piece => {
    const text = escape(piece.kind === 'text' ? piece.text : fill(`{{${piece.name}}}`, values))
    return piece.bold ? `<strong>${text}</strong>` : text
  }).join('')
  return `<p${paragraph.item ? ' class="item"' : ''}>${inner}</p>`
}

/** Documento HTML completo para impressão ou PDF, a partir do texto do contrato (já preenchido ou ainda modelo). */
export function documentHtml(content: string, pageTitle: string, values: Record<string, string> = {}) {
  const draft = parseTemplate(content)
  const html = (text: string) => paragraphs(text).map(item => paragraphHtml(item, values)).join('')
  const body = [
    draft.title && `<h1>${escape(fill(draft.title, values))}</h1>`,
    html(draft.preamble),
    ...draft.clauses.map((item, index) => `<h2>${escape(fill(clauseHeading(index + 1, item.title, draft.numbered), values))}</h2>${html(item.text)}`),
    html(draft.closing),
    draft.signatures.length && `<div class="signatures">${draft.signatures.map(item =>
      `<div><span></span><strong>${escape(item.name ? fill(item.name, values) : '')}</strong><small>${escape(item.role)}</small></div>`).join('')}</div>`,
  ].filter(Boolean).join('\n')
  return `<!doctype html><meta charset="utf-8"><title>${escape(pageTitle)}</title>
<style>
  body { font: 11.5pt/1.55 Georgia, serif; color: #111; max-width: 720px; margin: 40px auto; padding: 0 24px; }
  h1 { font-size: 13pt; text-align: center; text-transform: uppercase; margin: 0 0 22px; }
  h2 { font-size: 11.5pt; text-transform: uppercase; margin: 20px 0 8px; }
  p { margin: 0 0 8px; text-align: justify; }
  p.item { padding-left: 24px; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 42px 40px; margin-top: 48px; break-inside: avoid; }
  .signatures div { display: grid; justify-items: center; text-align: center; gap: 2px; }
  .signatures span { width: 100%; border-top: 1px solid #111; margin-bottom: 4px; }
  .signatures small { font-size: 9.5pt; letter-spacing: .06em; }
  @page { margin: 22mm 18mm; }
</style>
<body>${body}</body>`
}
