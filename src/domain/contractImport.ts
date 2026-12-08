import type { ContractKind } from './contracts'
import { newId, type TemplateClause, type TemplateDraft, type TemplateSignature } from './contractTemplate'

/**
 * Importação de um contrato de exemplo (PDF ou Word) para a tela de modelos.
 *
 * Quem lê o arquivo (features/contracts/importFile) entrega linhas de texto; aqui elas viram a estrutura do modelo:
 * título, preâmbulo, cláusulas, encerramento e assinaturas. Opcionalmente, os dados do exemplo (nomes, CPF/CNPJ,
 * endereços, valores, datas, lacunas "_____") viram campos variáveis, e os valores originais voltam como exemplo para a
 * pré-visualização. É heurística: a pessoa confere e ajusta nos módulos depois.
 */
export interface SourceLine {
  text: string
  /** Espaço vertical maior antes da linha (PDF): começa parágrafo. */
  gap?: boolean
  /** Parágrafo inteiro já delimitado pelo arquivo (Word): não se junta ao anterior. */
  complete?: boolean
  /** Parágrafo todo em negrito ou com estilo de título (Word). */
  bold?: boolean
  heading?: boolean
  /** Página e posição na página (PDF), para descartar cabeçalhos e rodapés repetidos. */
  page?: number
  edge?: 'top' | 'bottom'
}

export interface ImportResult {
  draft: TemplateDraft
  /** Valores originais dos campos criados, para a pré-visualização. */
  samples: Record<string, string>
  kind: ContractKind
  variables: { name: string; value: string }[]
  warnings: string[]
}

interface Para { text: string; bold?: boolean; heading?: boolean; complete?: boolean }

const letters = /[A-Za-zÀ-ÖØ-öø-ÿ]/g
const upperLetters = /[A-ZÀ-ÖØ-Þ]/g
const sentenceEnd = /[.;:!?]["”')]?$/
const itemStart = /^(\d+(?:\.\d+)+\.?|\d+\)|\([ivxlcdm]+\)|\([a-z]\)|[a-z]\)|[IVXLC]+\s*[-–]|par[áa]grafo\s)\s*/i
const underscoreOnly = /^(?:\d+[.)]?\s*)?[_\s.]{3,}$/
const roleWords = 'CONTRATANTES?|CONTRATAD[AO]S?|TESTEMUNHAS?|FIADOR(?:A|ES)?|INTERVENIENTES?|LOCADOR(?:A|ES)?|LOCAT[ÁA]RI[AO]S?|COMODANTES?|COMODAT[ÁA]RI[AO]S?|ANUENTES?|AVALISTAS?|OUTORGANTES?|OUTORGAD[AO]S?'
const roleOnly = new RegExp(`^(?:\\d+[.)]?\\s*)?(${roleWords})(?:\\s*\\d+)?\\s*:?$`, 'i')
const roleWithName = new RegExp(`^(${roleWords})\\s*[:\\-–]\\s*(.+)$`, 'i')
const ordinalWords = 'PRIMEIRA|SEGUNDA|TERCEIRA|QUARTA|QUINTA|SEXTA|S[ÉE]TIMA|OITAVA|NONA|D[ÉE]CIMA|VIG[ÉE]SIMA|TRIG[ÉE]SIMA|QUADRAG[ÉE]SIMA|QUINQUAG[ÉE]SIMA|[ÚU]NICA'
const clauseHeadingRe = new RegExp(`^CL[ÁA]USULA\\s+((?:(?:${ordinalWords})\\s*)+|\\d+\\s*[ªºa°]?)\\s*(?:[-–—:.)]\\s*)?(.*)$`, 'i')
const numberedHeadingRe = /^(\d{1,2}|[IVXLC]{1,6})\s*[-–—.)]\s+(.+)$/
const closingRe = /^(?:e,?\s+)?(?:assim,?\s+)?(?:por\s+)?(?:estarem|estando|se acharem|acharem)\s+(?:assim\s+)?(?:justas?|justos?|de acordo|ajustad|cientes)|^e,?\s+por\s+estarem|^as partes assinam|^firmam o presente/i
const months = 'janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro'
const longDate = new RegExp(`\\b\\d{1,2}º?\\s+de\\s+(?:${months})\\s+de\\s+\\d{4}\\b`, 'i')
const shortDate = /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/

const clean = (text: string) => text.replace(/[^\S\t]+/g, ' ').replace(/ *\t[\t ]*/g, '\t').trim()

function isUpper(text: string) {
  const all = text.match(letters)?.length ?? 0
  return all >= 3 && (text.match(upperLetters)?.length ?? 0) / all >= 0.85
}

/** "DO OBJETO E DO PREÇO" → "Do objeto e do preço". */
export function sentenceCase(text: string) {
  if (!isUpper(text)) return text
  const lower = text.toLocaleLowerCase('pt-BR')
  return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1)
}

type Heading = { title: string; clause: boolean; rest: string }

/** Reconhece o cabeçalho de uma cláusula. `rest` é texto que veio na mesma linha depois do título. */
function headingOf(paragraph: Para): Heading | null {
  const text = paragraph.text.replace(/\*\*/g, '').replace(/\t/g, ' ').trim()
  if (text.length > 260) return null
  const clause = text.match(clauseHeadingRe)
  if (clause) {
    const after = clause[2].trim()
    // "CLÁUSULA 1ª – DO OBJETO: 1.1 O objeto é…": o título é a parte em maiúsculas.
    const split = after.match(/^(.{2,110}?)(?:\s*[:.–-]\s+|\s+)(?=\d+\.\d+\s|[A-ZÀ-Ú][a-zà-ú])(.*)$/)
    if (split && isUpper(split[1])) return { title: split[1].trim(), clause: true, rest: split[2].trim() }
    if (after.length > 120) return { title: '', clause: true, rest: after }
    return { title: after.replace(/[.:]$/, ''), clause: true, rest: '' }
  }
  if (text.length > 120) return null
  const numbered = text.match(numberedHeadingRe)
  if (numbered && isUpper(numbered[2]) && !sentenceEnd.test(numbered[2].replace(/[:.]$/, ''))) return { title: text.replace(/[.:]$/, ''), clause: false, rest: '' }
  if ((paragraph.heading || paragraph.bold) && text.length <= 100 && isUpper(text) && !/^(?:\(?[IVX]+\)|contratante|contratad)/i.test(text)) return { title: text.replace(/[.:]$/, ''), clause: false, rest: '' }
  if (isUpper(text) && text.length <= 90 && /^D[AOE]S?\s/i.test(text)) return { title: text.replace(/[.:]$/, ''), clause: false, rest: '' }
  return null
}

const pageNumber = /^(?:p[áa]g(?:ina)?\.?\s*)?\d{1,3}(?:\s*(?:de|\/)\s*\d{1,3})?$/i

/** Tira números de página e cabeçalhos/rodapés que se repetem em mais de uma página. */
function dropPageFurniture(lines: SourceLine[]) {
  const pages = new Set(lines.map(line => line.page).filter(page => page != null)).size
  const key = (text: string) => clean(text).replace(/\d+/g, '#').toLowerCase()
  const seen = new Map<string, Set<number>>()
  for (const line of lines) if (line.edge && line.page != null) {
    const set = seen.get(key(line.text)) ?? new Set<number>()
    set.add(line.page)
    seen.set(key(line.text), set)
  }
  return lines.filter(line => {
    const text = clean(line.text)
    if (!text) return false
    if (line.edge && pageNumber.test(text)) return false
    if (line.edge && pages > 1 && (seen.get(key(line.text))?.size ?? 0) > 1) return false
    return true
  })
}

/** Junta as linhas quebradas do PDF em parágrafos; os do Word já vêm prontos. */
function toParagraphs(lines: SourceLine[]): Para[] {
  const result: Para[] = []
  for (const line of dropPageFurniture(lines)) {
    const text = clean(line.text)
    const current = result[result.length - 1]
    const startsNew = !current || line.complete || current.complete || line.gap || !!headingOf({ text }) || !!headingOf(current) ||
      itemStart.test(text) || (sentenceEnd.test(current.text) && /^[A-ZÀ-Ú"“(\d]/.test(text)) || underscoreOnly.test(text) ||
      underscoreOnly.test(current.text) || roleOnly.test(text) || roleOnly.test(current.text) || text.includes('\t') || current.text.includes('\t') ||
      (isUpper(current.text) && !isUpper(text))
    if (startsNew) result.push({ text, bold: line.bold, heading: line.heading, complete: line.complete })
    else current.text = current.text.endsWith('-') && /^[a-zà-ú]/.test(text) ? current.text.slice(0, -1) + text : `${current.text} ${text}`
  }
  return result
}

function bodyText(paragraphs: Para[]) {
  return paragraphs.map(paragraph => {
    let text = paragraph.text.replace(/\t+/g, ' ')
    const unit = text.match(/^(PAR[ÁA]GRAFO\s+(?:[ÚU]NICO|\S+)\s*[-–:.]?)\s*/i)
    if (unit && !text.startsWith('**')) text = `**${unit[1].trim()}** ${text.slice(unit[0].length)}`
    else if (paragraph.bold && !text.includes('**') && text.length > 0) text = `**${text}**`
    return text
  }).join('\n')
}

/** Separa assinaturas (linhas "_____", nomes e papéis) do texto do encerramento. */
function splitSignatures(paragraphs: Para[]) {
  const closing: Para[] = []
  const signatures: TemplateSignature[] = []
  let pending: TemplateSignature[] = []
  let started = false
  let witnessBlock = false
  for (const paragraph of paragraphs) {
    const columns = paragraph.text.split('\t').map(part => part.replace(/\*\*/g, '').trim()).filter(Boolean)
    const plain = columns.join(' ')
    if (columns.length && columns.every(part => underscoreOnly.test(part))) {
      started = true
      pending = columns.map(() => ({ id: newId(), name: '', role: witnessBlock ? 'TESTEMUNHA' : '' }))
      signatures.push(...pending)
      continue
    }
    if (/^testemunhas?\s*:?$/i.test(plain)) { started = true; witnessBlock = true; continue }
    if (columns.length && columns.every(part => roleOnly.test(part))) {
      started = true
      columns.forEach((part, index) => {
        const role = part.match(roleOnly)![1].toLocaleUpperCase('pt-BR').replace(/S$/, '')
        const target = pending.find((item, position) => !item.role || (position === index && item.role === 'TESTEMUNHA'))
        if (target) target.role = role
        else signatures.push({ id: newId(), name: '', role })
      })
      pending = pending.filter(item => !item.role)
      continue
    }
    const named = plain.match(roleWithName)
    if (named && plain.length < 140 && !/_{3,}/.test(named[2])) {
      started = true
      signatures.push({ id: newId(), name: named[2].replace(/[,;.]$/, '').trim(), role: named[1].toLocaleUpperCase('pt-BR').replace(/S$/, '') })
      continue
    }
    if (started) {
      if (/^(?:nome|cpf|rg|cnpj|e-?mail)\s*[:n]/i.test(plain)) continue
      const empty = pending.filter(item => !item.name)
      if (empty.length && plain.length < 90 && !closingRe.test(plain) && !longDate.test(plain)) {
        columns.forEach((part, index) => { if (empty[index]) empty[index].name = part.replace(/[,;]$/, '') })
        continue
      }
      if (plain.length < 90 && !sentenceEnd.test(plain)) continue
    }
    closing.push(paragraph)
  }
  return { closing, signatures: signatures.filter(item => item.name || item.role) }
}

export function guessKind(title: string): ContractKind {
  if (/aditivo/i.test(title)) return 'amendment'
  if (/fornecimento|compra e venda|aquisi/i.test(title)) return 'supply'
  if (/servi[çc]o/i.test(title)) return 'service'
  return 'other'
}

/** Monta a estrutura do modelo a partir das linhas do arquivo. */
export function structureFromLines(lines: SourceLine[]): { draft: TemplateDraft; warnings: string[] } {
  const paragraphs = toParagraphs(lines)
  const warnings: string[] = []
  // Título: o primeiro parágrafo em maiúsculas que fala em contrato/termo; o que vier antes (timbre) é descartado.
  let start = 0
  let title = ''
  // Título em negrito ou com estilo de título no Word parece cabeçalho; só não pode ser cabeçalho de cláusula ("CLÁUSULA…", "DO OBJETO").
  const titleLike = (item: Para) => !headingOf(item)?.clause && !/^D[AOE]S?\s/i.test(item.text.replace(/\*\*/g, ''))
  const titleAt = paragraphs.slice(0, 6).findIndex(item => isUpper(item.text) && /contrato|termo|instrumento|aditivo|acordo|ajuste|conv[êe]nio/i.test(item.text) && titleLike(item))
  if (titleAt >= 0) { title = paragraphs[titleAt].text; start = titleAt + 1 }
  else if (paragraphs[0] && isUpper(paragraphs[0].text) && paragraphs[0].text.length <= 200 && titleLike(paragraphs[0]) && !headingOf(paragraphs[0])) { title = paragraphs[0].text; start = 1 }
  else warnings.push('Não encontramos o título do documento; informe-o em Identificação.')
  while (title && paragraphs[start] && isUpper(paragraphs[start].text) && !headingOf(paragraphs[start]) && paragraphs[start].text.length < 120 && title.length < 200) {
    title = `${title} ${paragraphs[start].text}`
    start += 1
  }
  title = title.replace(/\*\*/g, '').replace(/\t/g, ' ').trim()

  const preamble: Para[] = []
  const clauses: { heading: Heading; body: Para[] }[] = []
  for (let index = start; index < paragraphs.length; index += 1) {
    const paragraph = paragraphs[index]
    const heading = headingOf(paragraph)
    if (heading) {
      // "CLÁUSULA PRIMEIRA" numa linha e "DO OBJETO" na seguinte.
      const next = paragraphs[index + 1]
      if (heading.clause && !heading.title && !heading.rest && next && isUpper(next.text) && next.text.length <= 110 && !headingOf({ text: next.text })?.clause) {
        heading.title = next.text.replace(/\*\*/g, '').replace(/[.:]$/, '').trim()
        index += 1
      }
      clauses.push({ heading, body: heading.rest ? [{ text: heading.rest }] : [] })
    } else if (clauses.length) clauses[clauses.length - 1].body.push(paragraph)
    else preamble.push(paragraph)
  }

  // Encerramento: do "E, por estarem assim justas…" (ou da data, ou da primeira linha de assinatura) em diante.
  const tail = clauses.length ? clauses[clauses.length - 1].body : preamble
  let cut = tail.findIndex(item => closingRe.test(item.text.replace(/\*\*/g, '')))
  if (cut < 0) cut = tail.findIndex(item => (longDate.test(item.text) || shortDate.test(item.text)) && item.text.length < 140 && /,/.test(item.text))
  if (cut < 0) cut = tail.findIndex(item => underscoreOnly.test(item.text.split('\t')[0]) || roleOnly.test(item.text.split('\t')[0].trim()))
  const ending = cut >= 0 ? tail.splice(cut) : []
  const { closing, signatures } = splitSignatures(ending)

  const numbered = clauses.length > 0 && clauses.every(item => item.heading.clause)
  if (!clauses.length) warnings.push('Não encontramos cláusulas; o texto ficou todo no preâmbulo. Separe as cláusulas no módulo Cláusulas.')
  const draftClauses: TemplateClause[] = clauses.map(item => ({
    id: newId(), title: numbered ? sentenceCase(item.heading.title) : item.heading.title, text: bodyText(item.body),
  }))
  return {
    draft: { title, preamble: bodyText(preamble), clauses: draftClauses, numbered: numbered || !clauses.length, closing: bodyText(closing), signatures },
    warnings,
  }
}

/* ----------------------------------------------------- dados → campos variáveis --- */

const patterns = {
  cnpj: /\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g,
  cpf: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g,
  cep: /\b\d{2}\.?\d{3}-\d{3}\b/g,
  email: /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g,
  phone: /\(\d{2}\)\s?9?\d{4}-?\d{4}\b/g,
  money: /R\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?/g,
}
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

type Party = 'contratante' | 'contratada'

function partyOf(paragraph: string): Party | null {
  const named = paragraph.match(/denominad[oa](?:\(a\))?\s+(?:simplesmente\s+)?(?:de\s+)?(?:como\s+)?["“”'*]*\s*(contratante|contratad[ao])/i)
  if (named) return /contratante/i.test(named[1]) ? 'contratante' : 'contratada'
  const hasBuyer = /contratante/i.test(paragraph), hasSeller = /contratad[ao]/i.test(paragraph)
  if (hasBuyer !== hasSeller) return hasBuyer ? 'contratante' : 'contratada'
  return null
}

const genericBases = new Set(['cnpj', 'cpf', 'cep', 'email', 'telefone', 'data', 'valor'])

class Fields {
  private byValue = new Map<string, { name: string; base: string }>()
  private byName = new Map<string, string>()
  private blank = 0
  readonly samples: Record<string, string> = {}
  /**
   * Nome do campo para o valor. O mesmo valor reaproveita o campo quando o significado é o mesmo, ou quando o achado é
   * genérico (um CPF solto que já era o documento do contratante). "Curitiba" como foro e como cidade são campos distintos.
   */
  name(value: string, base: string) {
    const key = value.trim()
    const known = this.byValue.get(key)
    if (known && (known.base === base || genericBases.has(base))) return known.name
    let name = base, counter = 2
    while (this.byName.has(name)) name = `${base}_${counter++}`
    if (!known) this.byValue.set(key, { name, base })
    this.byName.set(name, key)
    this.samples[name] = key
    return name
  }
  /** Lacuna "_____": cada uma vira um campo novo, sem valor de exemplo. */
  gap() {
    let name: string
    do { this.blank += 1; name = this.blank === 1 ? 'campo' : `campo_${this.blank}` } while (this.byName.has(name))
    this.byName.set(name, '')
    this.samples[name] = ''
    return name
  }
}

const token = (name: string) => `{{${name}}}`
/** Troca só fora de campos já criados. */
function replaceOutside(text: string, pattern: RegExp, replacer: (match: string, ...groups: string[]) => string) {
  return text.split(/(\{\{[a-z0-9_]+\}\})/).map(part => part.startsWith('{{') ? part : part.replace(pattern, replacer as never)).join('')
}

/** Troca os dados do exemplo por campos variáveis. Devolve o modelo com os campos e os valores originais. */
export function extractVariables(draft: TemplateDraft) {
  const fields = new Fields()
  const names: { value: string; name: string }[] = []

  // 1. Qualificação das partes no preâmbulo: nome, representante, endereço, documentos, contatos.
  const preamble = draft.preamble.split('\n').map(paragraph => {
    const party = partyOf(paragraph)
    if (!party) return paragraph
    let text = paragraph
    // "CONTRATANTE: Fulano, …" ou "(I) Fulano, …": o nome vai até a primeira vírgula.
    const opening = text.replace(/^(?:\*\*)?\s*(?:contratante|contratad[ao])\s*[:\-–]\s*/i, '')
    const name = opening.match(/^(?:\*\*)?\s*(?:\(?\s*(?:[IVX]+|\d+)\s*\)|[IVX]+\s*[-–.])?\s*[-–.:]?\s*(?:\*\*)?\s*([^,*\n]{3,140}?)\s*(?:\*\*)?\s*,/)
    if (name && !/presente|instrumento|de um lado|doravante|outro lado|abaixo|_{2,}/i.test(name[1]) && /[A-Za-zÀ-ú]{2}/.test(name[1])) {
      names.push({ value: name[1].trim(), name: fields.name(name[1], `${party}_nome`) })
    }
    const agent = text.match(/representad[oa](?:\(a\))?\s+(?:neste ato\s+)?(?:por\s+)?(?:seus?\s+|sua\s+)?(?:(?:representante legal|s[óo]ci[oa](?:[- ]administrador[a]?)?|diretor[a]?(?: presidente)?|procurador[a]?|administrador[a]?)\s+)?(?:o\s+|a\s+)?(?:sr\.?\s*|sra\.?\s*)?(?:\*\*)?([A-ZÀ-Ú][a-zà-ú]+(?:\s+(?:d[aeo]s?\s+|e\s+)?[A-ZÀ-Ú][a-zà-ú]+)+)/i)
    const properName = (value: string) => value.split(/\s+/).filter(word => !/^(?:d[aeo]s?|e)$/.test(word)).every(word => /^[A-ZÀ-Ú]/.test(word))
    if (agent && properName(agent[1]) && !/^(?:Representante|Legal|S[óo]cio)/.test(agent[1])) names.push({ value: agent[1], name: fields.name(agent[1], `${party}_representante`) })
    text = text.replace(/((?:residente e domiciliad[oa](?:\(a\))?|com sede|sediad[oa]|estabelecid[oa]|com endere[çc]o|domiciliad[oa](?:\(a\))?)\s+(?:na|no|em|à|a)\s+)(.+?)(?=,?\s*(?:CEP\b|inscrit|neste ato|doravante|portador|representad|e-?mail|telefone)|;|$)/i,
      (_, lead: string, address: string) => `${lead}${token(fields.name(address.replace(/[,\s]+$/, ''), `${party}_endereco`))}`)
    const rg = text.match(/\bRG\s*(?:sob\s+)?(?:n[º°o.]?\s*)?([A-Z]{0,2}[\s-]?[\d][\d.-]{4,}[\dXx])/)
    if (rg) text = text.replace(rg[1], token(fields.name(rg[1], `${party}_rg`)))
    let documents = 0
    text = replaceOutside(text, new RegExp(`${patterns.cnpj.source}|${patterns.cpf.source}`, 'g'), match => {
      documents += 1
      const base = documents === 1 ? (party === 'contratada' && match.includes('/') ? 'contratada_cnpj' : `${party}_documento`) : `${party}_representante_cpf`
      return token(fields.name(match, base))
    })
    text = replaceOutside(text, patterns.cep, match => token(fields.name(match, `${party}_cep`)))
    text = replaceOutside(text, patterns.email, match => token(fields.name(match, `${party}_email`)))
    text = replaceOutside(text, patterns.phone, match => token(fields.name(match, `${party}_telefone`)))
    return text
  }).join('\n')

  // 2. Nomes das partes e representantes em todo o documento (também nas assinaturas).
  const swapNames = (text: string) => names.reduce((current, item) =>
    replaceOutside(current, new RegExp(escapeRegex(item.value), 'g'), () => token(item.name)), text)

  let money = 0
  const generic = (text: string, inClosing: boolean) => {
    let result = swapNames(text)
    result = replaceOutside(result, /(comarca\s+(?:de|da|do)\s+)([A-ZÀ-Ú][A-Za-zÀ-ú' ]+?(?:\s*[/-]\s*[A-Z]{2})?)(?=[,.;]|\s+(?:para|com|e\s|como)|$)/g,
      (_, lead: string, city: string) => `${lead}${token(fields.name(city, 'foro_comarca'))}`)
    result = replaceOutside(result, new RegExp(`(${patterns.money.source})(\\s*\\(([^)]{6,200})\\))?`, 'g'), (_, value: string, words?: string, inner?: string) => {
      money += 1
      const name = token(fields.name(value, money === 1 ? 'valor_total' : 'valor'))
      return words && inner ? `${name} (${token(fields.name(inner, money === 1 ? 'valor_extenso' : 'valor_extenso'))})` : name
    })
    if (inClosing) result = replaceOutside(result, new RegExp(`^([A-ZÀ-Ú][A-Za-zÀ-ú' ]{2,40}?(?:\\s*[/-]\\s*[A-Z]{2})?),\\s*(?=${longDate.source}|${shortDate.source})`, 'im'),
      (_, city: string) => `${token(fields.name(city, 'cidade'))}, `)
    result = replaceOutside(result, new RegExp(`${longDate.source}|${shortDate.source}`, 'gi'), match => token(fields.name(match, inClosing ? 'data_assinatura' : 'data')))
    result = replaceOutside(result, patterns.cnpj, match => token(fields.name(match, 'cnpj')))
    result = replaceOutside(result, patterns.cpf, match => token(fields.name(match, 'cpf')))
    result = replaceOutside(result, patterns.cep, match => token(fields.name(match, 'cep')))
    result = replaceOutside(result, patterns.email, match => token(fields.name(match, 'email')))
    result = replaceOutside(result, patterns.phone, match => token(fields.name(match, 'telefone')))
    result = replaceOutside(result, /_{4,}/g, () => token(fields.gap()))
    return result
  }

  const result: TemplateDraft = {
    ...draft,
    title: swapNames(draft.title),
    preamble: generic(preamble, false),
    clauses: draft.clauses.map(item => ({ ...item, text: generic(item.text, false) })),
    closing: generic(draft.closing, true),
    signatures: draft.signatures.map(item => ({ ...item, name: item.name ? swapNames(item.name) : '' })),
  }
  return { draft: result, samples: fields.samples }
}

/** Do texto do arquivo ao modelo pronto para revisar. */
export function importContract(lines: SourceLine[], options: { variables: boolean }): ImportResult {
  const { draft, warnings } = structureFromLines(lines)
  const base = options.variables ? extractVariables(draft) : { draft, samples: {} }
  return {
    draft: base.draft,
    samples: base.samples,
    kind: guessKind(draft.title),
    variables: Object.entries(base.samples).map(([name, value]) => ({ name, value })),
    warnings,
  }
}

/** Troca o nome de um campo em todo o modelo. */
export function renameVariable(draft: TemplateDraft, from: string, to: string): TemplateDraft {
  const pattern = new RegExp(`\\{\\{\\s*${escapeRegex(from)}\\s*\\}\\}`, 'g')
  const swap = (text: string) => text.replace(pattern, token(to))
  return {
    ...draft,
    title: swap(draft.title),
    preamble: swap(draft.preamble),
    clauses: draft.clauses.map(item => ({ ...item, title: swap(item.title), text: swap(item.text) })),
    closing: swap(draft.closing),
    signatures: draft.signatures.map(item => ({ ...item, name: swap(item.name) })),
  }
}
