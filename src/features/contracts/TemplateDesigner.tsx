// Tela de criação e revisão de modelos de contrato: módulos à esquerda, a folha ao lado.
//
// Cada módulo edita um pedaço do modelo; a pré-visualização é a mesma folha usada na leitura do contrato emitido, então
// o que se vê aqui é o que sai no documento. O modelo continua salvo como um texto só (veja domain/contractTemplate).

import {
  ArrowDown, ArrowLeft, ArrowUp, Braces, ChevronDown, ChevronUp, Eye, FileText, FileUp, Info, LibraryBig, ListOrdered, LoaderCircle,
  PenLine, Plus, Printer, RotateCcw, Save, Trash2, Upload, Users,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ElementType, type ReactNode } from 'react'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { contractKinds, templateVariables, type ContractKind, type TemplateInput } from '../../domain/contracts'
import {
  blankTemplate, clauseHeading, clauseLibrary, documentHtml, kindTitles, newId, parseTemplate, renumberClauses, serializeTemplate,
  starterTemplate, templateIssues, toVariableName, variableCatalog, variableLabel, type TemplateClause, type TemplateDraft,
} from '../../domain/contractTemplate'
import { Button, ErrorText, Field, IconButton } from '../../ui/components'
import { importContract, renameVariable, sentenceCase, type ImportResult } from '../../domain/contractImport'
import { ContractDocument, type DocumentSection } from './ContractDocument'
import { acceptedFiles, ImportFileError, readContractFile } from './importFile'
import './contracts.css'

type ModuleId = 'identificacao' | 'partes' | 'clausulas' | 'assinaturas' | 'variaveis'

const modules: { id: ModuleId; label: string; icon: ElementType; section: DocumentSection | null }[] = [
  { id: 'identificacao', label: 'Identificação', icon: FileText, section: 'titulo' },
  { id: 'partes', label: 'Partes e preâmbulo', icon: Users, section: 'preambulo' },
  { id: 'clausulas', label: 'Cláusulas', icon: ListOrdered, section: null },
  { id: 'assinaturas', label: 'Foro e assinaturas', icon: PenLine, section: 'encerramento' },
  { id: 'variaveis', label: 'Campos variáveis', icon: Braces, section: null },
]

export interface EditableTemplate { id: string; name: string; kind: ContractKind; version: number; body: string }

/* ------------------------------------------------------------------ campos --- */

/** Área de texto com o botão "Inserir campo": coloca a variável onde está o cursor. */
function TemplateText({ label, value, onChange, rows = 6, hint, onFocus }: {
  label: string; value: string; onChange: (value: string) => void; rows?: number; hint?: string; onFocus?: () => void
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const insert = (name: string) => {
    const element = area.current
    const token = `{{${name}}}`
    const start = element?.selectionStart ?? value.length
    const end = element?.selectionEnd ?? value.length
    onChange(value.slice(0, start) + token + value.slice(end))
    requestAnimationFrame(() => {
      if (!element) return
      element.focus()
      element.selectionStart = element.selectionEnd = start + token.length
    })
  }
  return <div className="designer-text">
    <Field label={label}>
      <textarea ref={area} rows={rows} value={value} onFocus={onFocus} onChange={event => onChange(event.target.value)} spellCheck />
    </Field>
    <p className="designer-hint">{hint ?? 'Cada linha é um parágrafo. **texto** sai em negrito; a numeração no começo da linha (1.1, (i), a)) também.'}</p>
    <VariablePicker onPick={insert} />
  </div>
}

function VariablePicker({ onPick }: { onPick: (name: string) => void }) {
  const [custom, setCustom] = useState('')
  const groups = [...new Set(variableCatalog.map(item => item.group))]
  const name = toVariableName(custom)
  return <details className="designer-picker">
    <summary><Braces size={14} /> Inserir campo variável</summary>
    <div className="designer-picker-body">
      {groups.map(group => <div key={group}>
        <p>{group}</p>
        <div className="chip-row">{variableCatalog.filter(item => item.group === group).map(item =>
          <button key={item.name} type="button" className="chip" title={`{{${item.name}}}`} onClick={() => onPick(item.name)}>{item.label}</button>)}</div>
      </div>)}
      <div>
        <p>Campo personalizado</p>
        <div className="designer-inline">
          <input aria-label="Nome do campo personalizado" placeholder="Ex.: número do pedido" maxLength={60} value={custom}
            onChange={event => setCustom(event.target.value)} onKeyDown={event => {
              if (event.key === 'Enter' && name) { event.preventDefault(); onPick(name); setCustom('') }
            }} />
          <Button variant="outline" disabled={!name} onClick={() => { onPick(name); setCustom('') }}><Plus size={15} /> Inserir</Button>
        </div>
        {custom && <small className="designer-hint">{name ? <>Entra como <code>{`{{${name}}}`}</code></> : 'Use letras e números.'}</small>}
      </div>
    </div>
  </details>
}

function ModuleHeading({ title, where, children }: { title: string; where: string; children?: ReactNode }) {
  return <div className="designer-module-heading">
    <div><h2>{title}</h2><p>{where}</p></div>
    {children && <div className="designer-actions">{children}</div>}
  </div>
}

/* ----------------------------------------------------------------- módulos --- */

type ModuleProps = { draft: TemplateDraft; change: (patch: Partial<TemplateDraft>) => void; focus: (section: DocumentSection | null) => void }

/** Upload de um contrato de exemplo: o texto vira título, partes, cláusulas e assinaturas do modelo. */
function ImportBox({ onImport }: { onImport: (result: ImportResult) => boolean }) {
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [asVariables, setAsVariables] = useState(true)
  const [error, setError] = useState('')
  const [report, setReport] = useState<{ file: string; result: ImportResult; warnings: string[] }>()
  const input = useRef<HTMLInputElement>(null)
  const read = async (file: File | undefined) => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    try {
      const { lines, warnings } = await readContractFile(file)
      const result = importContract(lines, { variables: asVariables })
      if (onImport(result)) setReport({ file: file.name, result, warnings: [...warnings, ...result.warnings] })
    } catch (failure) {
      setError(failure instanceof ImportFileError ? failure.message : 'Não foi possível ler o arquivo. Tente outro PDF ou Word.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  const summary = report && [
    report.result.draft.title ? 'título' : '',
    report.result.draft.preamble ? 'preâmbulo' : '',
    `${report.result.draft.clauses.length} cláusula(s)`,
    report.result.draft.closing ? 'encerramento' : '',
    `${report.result.draft.signatures.length} assinatura(s)`,
    asVariables ? `${report.result.variables.length} campo(s) variável(is)` : '',
  ].filter(Boolean).join(', ')
  return <div className="designer-import">
    <div className="designer-module-heading">
      <div><h3><Upload size={15} /> Importar de um contrato de exemplo</h3>
        <p>Envie um contrato pronto e o modelo é montado com os tópicos dele. Depois é só revisar nos módulos.</p></div>
    </div>
    <p className="designer-import-reminder" role="note"><Info size={15} />
      <span>O arquivo deve estar em <strong>PDF</strong> ou <strong>Word (.docx)</strong>. PDF escaneado ou foto não é lido; use o arquivo original
        gerado no editor de texto. O arquivo é lido aqui no navegador e não é enviado ao servidor.</span></p>
    <label className={`designer-drop${dragging ? ' is-dragging' : ''}${busy ? ' is-busy' : ''}`}
      onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); void read(event.dataTransfer.files[0]) }}>
      <input ref={input} type="file" accept={acceptedFiles} disabled={busy} onChange={event => void read(event.target.files?.[0])} />
      {busy ? <><LoaderCircle className="animate-spin" size={20} /> Lendo o contrato…</> :
        <><FileUp size={20} /><span><strong>Escolher arquivo</strong> ou arrastar para cá</span><small>PDF ou Word (.docx), até 20 MB</small></>}
    </label>
    <label className="inline-check">
      <input type="checkbox" checked={asVariables} onChange={event => setAsVariables(event.target.checked)} />
      <span>Trocar os dados do exemplo (nomes, CPF/CNPJ, endereços, valores, datas e lacunas “____”) por campos variáveis. Os valores originais
        aparecem na pré-visualização.</span>
    </label>
    {error && <p className="error-text" role="alert">{error}</p>}
    {report && <div className="success-text designer-import-report" role="status">
      <span><strong>{report.file}</strong> importado: {summary}. Confira cada módulo antes de salvar.</span>
      {report.warnings.length > 0 && <ul>{report.warnings.map(item => <li key={item}>{item}</li>)}</ul>}
    </div>}
  </div>
}

function Identification({ name, kind, setName, setKind, draft, change, isNew, restart, onImport }: ModuleProps & {
  name: string; kind: ContractKind; setName: (value: string) => void; setKind: (value: ContractKind) => void; isNew: boolean
  restart: (mode: 'starter' | 'blank') => void; onImport: (result: ImportResult) => boolean
}) {
  const variables = templateVariables(serializeTemplate(draft))
  return <div className="designer-module">
    <ModuleHeading title="Identificação" where="Nome do modelo na lista, tipo de contrato e título impresso no topo do documento." />
    <ImportBox onImport={onImport} />
    <div className="form-grid">
      <Field label="Nome do modelo"><input maxLength={100} value={name} placeholder="Ex.: Prestação de serviços de consultoria"
        onChange={event => setName(event.target.value)} /></Field>
      <Field label="Tipo"><select value={kind} onChange={event => setKind(event.target.value as ContractKind)}>
        {Object.entries(contractKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
    </div>
    <Field label="Título do documento"><input maxLength={200} value={draft.title} placeholder={kindTitles[kind]}
      onChange={event => change({ title: event.target.value })} /></Field>
    <label className="inline-check">
      <input type="checkbox" checked={draft.numbered} onChange={event => change({ numbered: event.target.checked })} />
      <span>Numerar as cláusulas automaticamente (CLÁUSULA PRIMEIRA, SEGUNDA…)</span>
    </label>
    <dl className="designer-stats">
      <div><dt>Cláusulas</dt><dd>{draft.clauses.length}</dd></div>
      <div><dt>Campos variáveis</dt><dd>{variables.length}</dd></div>
      <div><dt>Assinaturas</dt><dd>{draft.signatures.length}</dd></div>
    </dl>
    <div className="designer-box">
      <h3>Estrutura</h3>
      <p>{isNew ? 'O modelo começa com uma estrutura base genérica. ' : ''}Recomece quando quiser: com a estrutura base, que traz partes,
        cláusulas usuais e assinaturas para adaptar, ou em branco.</p>
      <div className="designer-actions">
        <Button variant="outline" onClick={() => restart('starter')}><RotateCcw size={15} /> Estrutura base</Button>
        <Button variant="outline" onClick={() => restart('blank')}><FileText size={15} /> Em branco</Button>
      </div>
    </div>
  </div>
}

const partySnippets: { label: string; text: string }[] = [
  { label: 'Contratante pessoa física', text: '**(I) {{contratante_nome}}**, {{contratante_nacionalidade}}, inscrito(a) no CPF sob nº {{contratante_documento}}, portador(a) do RG nº {{contratante_rg}}, residente e domiciliado(a) em {{contratante_endereco}}, CEP {{contratante_cep}}, doravante denominado(a) simplesmente “Contratante”;' },
  { label: 'Contratante pessoa jurídica', text: '**(I) {{contratante_nome}}**, inscrita no CNPJ sob nº {{contratante_documento}}, com sede em {{contratante_endereco}}, neste ato representada por {{contratante_representante}}, doravante denominada simplesmente “Contratante”;' },
  { label: 'Contratada', text: '**(II) {{contratada_nome}}**, inscrita no CNPJ sob nº {{contratada_cnpj}}, com sede em {{contratada_endereco}}, neste ato representada por {{contratada_representante}}, inscrito(a) no CPF sob nº {{contratada_representante_cpf}}, doravante denominada simplesmente “Contratada”.' },
]

function Parties({ draft, change, focus }: ModuleProps) {
  const append = (text: string) => change({ preamble: draft.preamble.trim() ? `${draft.preamble.trimEnd()}\n${text}` : text })
  return <div className="designer-module">
    <ModuleHeading title="Partes e preâmbulo" where="Abertura do contrato com a qualificação de quem contrata e de quem é contratado." />
    <div className="designer-box">
      <h3>Acrescentar qualificação</h3>
      <div className="chip-row">{partySnippets.map(item =>
        <button key={item.label} type="button" className="chip" onClick={() => append(item.text)}><Plus size={13} /> {item.label}</button>)}</div>
    </div>
    <TemplateText label="Texto do preâmbulo" rows={14} value={draft.preamble} onFocus={() => focus('preambulo')} onChange={preamble => change({ preamble })} />
  </div>
}

function Clauses({ draft, change, focus }: ModuleProps) {
  const [open, setOpen] = useState<string | null>(draft.clauses[0]?.id ?? null)
  const update = (id: string, patch: Partial<TemplateClause>) =>
    change({ clauses: draft.clauses.map(item => item.id === id ? { ...item, ...patch } : item) })
  const setClauses = (clauses: TemplateClause[]) => change({ clauses: renumberClauses(clauses) })
  const toggle = (id: string, index: number) => {
    const next = open === id ? null : id
    setOpen(next)
    focus(next ? `clausula-${index}` : null)
  }
  const move = (index: number, by: number) => {
    const clauses = [...draft.clauses]
    const [item] = clauses.splice(index, 1)
    clauses.splice(index + by, 0, item)
    setClauses(clauses)
    if (open === item.id) focus(`clausula-${index + by}`)
  }
  const add = (title = '', text = '') => {
    const item = { id: newId(), title, text: text || `${draft.clauses.length + 1}.1 ` }
    setClauses([...draft.clauses, item])
    setOpen(item.id)
    focus(`clausula-${draft.clauses.length}`)
  }
  const present = new Set(draft.clauses.map(item => item.title.trim().toLocaleLowerCase('pt-BR')))
  return <div className="designer-module">
    <ModuleHeading title="Cláusulas" where="Acrescente, reordene, renomeie ou remova cláusulas. Os itens 1.1, 1.2… acompanham a posição da cláusula.">
      <Button variant="outline" onClick={() => add()}><Plus size={15} /> Nova cláusula</Button>
    </ModuleHeading>
    <ol className="clause-list">{draft.clauses.map((item, index) => {
      const isOpen = open === item.id
      const heading = clauseHeading(index + 1, item.title, draft.numbered) || `Cláusula ${index + 1} sem título`
      return <li key={item.id} className={isOpen ? 'is-open' : undefined}>
        <div className="clause-head">
          <button type="button" className="clause-toggle" aria-expanded={isOpen} onClick={() => toggle(item.id, index)}>
            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}<span>{heading}</span>
          </button>
          <div className="clause-tools">
            <IconButton label="Mover para cima" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></IconButton>
            <IconButton label="Mover para baixo" disabled={index === draft.clauses.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></IconButton>
            <IconButton label="Remover cláusula" onClick={() => {
              if ((item.text.trim().length < 12 && !item.title) || window.confirm(`Remover “${heading}”?`)) setClauses(draft.clauses.filter(clause => clause.id !== item.id))
            }}><Trash2 size={15} /></IconButton>
          </div>
        </div>
        {isOpen && <div className="clause-body">
          <Field label={draft.numbered ? 'Título (depois de “CLÁUSULA …”)' : 'Título da cláusula'}>
            <input maxLength={160} value={item.title} placeholder="Ex.: Do objeto" onFocus={() => focus(`clausula-${index}`)}
              onChange={event => update(item.id, { title: event.target.value })} />
          </Field>
          <TemplateText label="Texto da cláusula" rows={12} value={item.text} onFocus={() => focus(`clausula-${index}`)}
            onChange={text => update(item.id, { text })} />
        </div>}
      </li>
    })}</ol>
    {!draft.clauses.length && <p className="designer-hint">Nenhuma cláusula ainda.</p>}
    <div className="designer-box">
      <h3><LibraryBig size={15} /> Cláusulas prontas</h3>
      <p>Acrescente ao final e adapte o texto.</p>
      <div className="chip-row">{clauseLibrary.map(item => {
        const added = present.has(item.title.toLocaleLowerCase('pt-BR'))
        return <button key={item.title} type="button" className="chip" disabled={added} title={added ? 'Já está no modelo' : undefined}
          onClick={() => add(item.title, item.text)}><Plus size={13} /> {item.title.replace(/^D[aoe]s? /, '')}</button>
      })}</div>
    </div>
  </div>
}

function Signatures({ draft, change, focus }: ModuleProps) {
  const update = (id: string, patch: { name?: string; role?: string }) =>
    change({ signatures: draft.signatures.map(item => item.id === id ? { ...item, ...patch } : item) })
  return <div className="designer-module">
    <ModuleHeading title="Foro e assinaturas" where="Fecho do contrato, local e data, e os blocos de assinatura no fim do documento." />
    <TemplateText label="Encerramento" rows={6} value={draft.closing} onFocus={() => focus('encerramento')} onChange={closing => change({ closing })} />
    <div className="designer-box" onFocus={() => focus('assinaturas')}>
      <div className="designer-module-heading">
        <div><h3>Blocos de assinatura</h3><p>O nome aceita campos variáveis, como {'{{contratante_nome}}'}. Deixe em branco para assinar à mão.</p></div>
        <Button variant="outline" onClick={() => change({ signatures: [...draft.signatures, { id: newId(), name: '', role: '' }] })}><Plus size={15} /> Assinatura</Button>
      </div>
      <ul className="signature-rows">{draft.signatures.map((item, index) => <li key={item.id}>
        <Field label={`Nome ${index + 1}`}><input maxLength={160} value={item.name} placeholder="{{contratante_nome}}" onChange={event => update(item.id, { name: event.target.value })} /></Field>
        <Field label="Papel"><input maxLength={60} value={item.role} placeholder="CONTRATANTE" onChange={event => update(item.id, { role: event.target.value })} /></Field>
        <IconButton label="Remover assinatura" onClick={() => change({ signatures: draft.signatures.filter(row => row.id !== item.id) })}><Trash2 size={15} /></IconButton>
      </li>)}</ul>
      <div className="chip-row">
        {['CONTRATANTE', 'CONTRATADA', 'TESTEMUNHA', 'FIADOR', 'INTERVENIENTE'].map(role =>
          <button key={role} type="button" className="chip" onClick={() => change({ signatures: [...draft.signatures, { id: newId(), name: '', role }] })}>
            <Plus size={13} /> {role.charAt(0) + role.slice(1).toLocaleLowerCase('pt-BR')}</button>)}
      </div>
    </div>
  </div>
}

/** Troca o nome de um campo no modelo inteiro: os nomes genéricos da importação (campo_2, cpf) viram nomes que dizem algo. */
function RenameVariable({ name, used, onRename }: { name: string; used: string[]; onRename: (to: string) => void }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const target = toVariableName(value)
  if (!open) return <Button variant="ghost" onClick={() => setOpen(true)}>Renomear</Button>
  const apply = () => {
    if (!target || target === name) return
    if (used.includes(target) && !window.confirm(`Já existe o campo {{${target}}}. Juntar os dois em um só?`)) return
    onRename(target)
    setOpen(false)
    setValue('')
  }
  return <div className="designer-inline variable-rename">
    <input autoFocus list="hammer-variable-catalog" aria-label={`Novo nome para ${variableLabel(name)}`} placeholder="Novo nome" maxLength={60} value={value}
      onChange={event => setValue(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); apply() }
        if (event.key === 'Escape') setOpen(false)
      }} />
    <Button variant="outline" disabled={!target || target === name} onClick={apply}>Aplicar</Button>
    <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
  </div>
}

function Variables({ draft, samples, setSamples, rename }: ModuleProps & {
  samples: Record<string, string>; setSamples: (values: Record<string, string>) => void; rename: (from: string, to: string) => void
}) {
  const where = (name: string) => {
    const token = new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`)
    const places: string[] = []
    if (token.test(draft.title)) places.push('Título')
    if (token.test(draft.preamble)) places.push('Preâmbulo')
    draft.clauses.forEach((item, index) => { if (token.test(item.title) || token.test(item.text)) places.push(`Cl. ${index + 1}`) })
    if (token.test(draft.closing)) places.push('Encerramento')
    if (draft.signatures.some(item => token.test(item.name))) places.push('Assinaturas')
    return places.join(', ')
  }
  const names = templateVariables(serializeTemplate(draft))
  return <div className="designer-module">
    <ModuleHeading title="Campos variáveis" where="Preenchidos em cada contrato redigido a partir deste modelo. Os valores de exemplo só servem para conferir a pré-visualização e não são salvos.">
      {Object.values(samples).some(Boolean) && <Button variant="outline" onClick={() => setSamples({})}>Limpar exemplos</Button>}
    </ModuleHeading>
    {names.length ? <ul className="variable-rows">{names.map(name => <li key={name}>
      <div><strong>{variableLabel(name)}</strong><small><code>{`{{${name}}}`}</code> · {where(name)}</small>
        <RenameVariable name={name} used={names} onRename={to => rename(name, to)} /></div>
      <input aria-label={`Exemplo para ${variableLabel(name)}`} placeholder="Valor de exemplo" maxLength={300} value={samples[name] ?? ''}
        onChange={event => setSamples({ ...samples, [name]: event.target.value })} />
    </li>)}</ul> : <p className="designer-hint">Nenhum campo variável. Use “Inserir campo variável” nos textos dos outros módulos.</p>}
    <datalist id="hammer-variable-catalog">{variableCatalog.filter(item => !names.includes(item.name)).map(item =>
      <option key={item.name} value={item.name}>{item.label}</option>)}</datalist>
  </div>
}

/* -------------------------------------------------------------------- tela --- */

export function TemplateDesigner({ template, onClose, onSaved }: { template?: EditableTemplate; onClose: () => void; onSaved: (message: string) => void }) {
  const [name, setName] = useState(template?.name ?? '')
  const [kind, setKindState] = useState<ContractKind>(template?.kind ?? 'service')
  const [draft, setDraft] = useState<TemplateDraft>(() => template ? parseTemplate(template.body) : starterTemplate('service'))
  const [module, setModule] = useState<ModuleId>('identificacao')
  const [focus, setFocus] = useState<DocumentSection | null>('titulo')
  const [samples, setSamples] = useState<Record<string, string>>({})
  const [changed, setChanged] = useState(false)
  const save = useWorkspaceMutation((input: TemplateInput) => apiClient.write(template ? `contracts/templates/${encodeURIComponent(template.id)}` : 'contracts/templates',
    template ? 'PUT' : 'POST', input), [['contracts']])

  const body = useMemo(() => serializeTemplate(draft), [draft])
  const issues = templateIssues(name, draft)
  const change = (patch: Partial<TemplateDraft>) => { setDraft(current => ({ ...current, ...patch })); setChanged(true) }
  const setKind = (value: ContractKind) => {
    // O título acompanha o tipo enquanto ainda for o título padrão do tipo anterior.
    if (draft.title === kindTitles[kind]) change({ title: kindTitles[value] })
    setKindState(value)
    setChanged(true)
  }
  const restart = (mode: 'starter' | 'blank') => {
    if (changed || template) if (!window.confirm('Substituir todo o texto do modelo? O que foi escrito aqui será descartado.')) return
    setDraft(mode === 'starter' ? starterTemplate(kind) : blankTemplate(kind))
    setChanged(true)
  }
  const applyImport = (result: ImportResult) => {
    if ((changed || template) && !window.confirm('Substituir o texto atual do modelo pelo do arquivo importado?')) return false
    setDraft(result.draft)
    setSamples(result.samples)
    if (!template) setKindState(result.kind)
    if (!name.trim() && result.draft.title) setName(sentenceCase(result.draft.title).slice(0, 100))
    setChanged(true)
    setFocus('titulo')
    return true
  }
  const rename = (from: string, to: string) => {
    setDraft(current => renameVariable(current, from, to))
    setSamples(current => {
      const next = { ...current }
      if (!next[to]?.trim()) next[to] = next[from] ?? ''
      delete next[from]
      return next
    })
    setChanged(true)
  }
  const leave = () => {
    if (save.isPending) return
    if (changed && !window.confirm('Há alterações não salvas neste modelo. Sair mesmo assim?')) return
    onClose()
  }
  const submit = () => {
    if (issues.length) return
    save.mutate({ name: name.trim(), kind, body }, {
      onSuccess: () => onSaved(template ? `Modelo “${name.trim()}” salvo na versão ${template.version + 1}.` : `Modelo “${name.trim()}” criado.`),
    })
  }
  const print = () => {
    const page = window.open('', '_blank')
    if (!page) return
    page.document.write(documentHtml(body, name || 'Modelo de contrato', samples))
    page.document.close()
    page.print()
  }

  useEffect(() => {
    if (!changed) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])

  // Leva a folha até o trecho em edição, um quadro depois para não brigar com a renderização do módulo novo.
  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const area = sheet.current
    if (!area || !focus) return
    const frame = requestAnimationFrame(() => {
      const element = area.querySelector<HTMLElement>(`[data-secao="${focus}"]`)
      if (!element) return
      const top = element.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop - 18
      area.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [focus])

  const openModule = (id: ModuleId) => {
    setModule(id)
    const section = modules.find(item => item.id === id)?.section
    if (section) setFocus(section)
  }
  const pendingIn: Partial<Record<ModuleId, boolean>> = {
    identificacao: name.trim().length < 3 || !draft.title.trim(),
    partes: !draft.preamble.trim(),
    clausulas: !draft.clauses.some(item => item.text.trim()) || (!draft.numbered && draft.clauses.some(item => !item.title.trim())),
  }
  const props: ModuleProps = { draft, change, focus: setFocus }
  const variables = templateVariables(body)

  return <div className="designer">
    <div className="designer-top">
      <div>
        <button type="button" className="quiet-link designer-back" onClick={leave}><ArrowLeft size={15} /> Voltar para contratos</button>
        <h1>{template ? `Revisar modelo · versão ${template.version + 1}` : 'Novo modelo'}</h1>
        <p>{name.trim() || 'Modelo sem nome'} · {contractKinds[kind]} · {variables.length} campo(s) variável(is)
          {changed ? ' · alterações não salvas' : template ? ` · versão ${template.version} salva` : ''}</p>
      </div>
      <div className="designer-actions">
        <Button variant="outline" onClick={print}><Printer size={16} /> Imprimir prévia</Button>
        <Button disabled={save.isPending || issues.length > 0} onClick={submit}>
          <Save size={16} /> {save.isPending ? 'Salvando…' : template ? 'Salvar nova versão' : 'Salvar modelo'}</Button>
      </div>
    </div>

    <nav className="designer-tabs" aria-label="Módulos do modelo">{modules.map(item => {
      const Icon = item.icon
      return <button key={item.id} type="button" aria-current={module === item.id ? 'page' : undefined} onClick={() => openModule(item.id)}>
        <Icon size={15} /> {item.label}
        {pendingIn[item.id] && <span className="designer-dot" aria-label="falta preencher" />}
      </button>
    })}</nav>

    <div className="designer-grid">
      <section className="panel designer-form" aria-label="Edição do modelo">
        {module === 'identificacao' && <Identification {...props} name={name} kind={kind} isNew={!template} restart={restart} onImport={applyImport}
          setName={value => { setName(value); setChanged(true) }} setKind={setKind} />}
        {module === 'partes' && <Parties {...props} />}
        {module === 'clausulas' && <Clauses {...props} />}
        {module === 'assinaturas' && <Signatures {...props} />}
        {module === 'variaveis' && <Variables {...props} samples={samples} setSamples={setSamples} rename={rename} />}
        {issues.length > 0 && <ul className="designer-issues">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
        <ErrorText error={save.error} />
      </section>

      <aside className="designer-preview" aria-label="Pré-visualização">
        <div className="designer-preview-head">
          <h2><Eye size={15} /> Pré-visualização</h2>
          <span><i aria-hidden="true" /> campo variável</span>
        </div>
        <div ref={sheet} className="paper-scroll">
          <ContractDocument content={body} values={samples} blanks focus={focus} />
        </div>
      </aside>
    </div>
  </div>
}
