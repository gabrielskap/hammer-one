import { FileJson, FileSpreadsheet } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../../app/context'
import { Badge, Button, Empty, ErrorText, Field, Notice, PageHeading } from '../../ui/components'
import { importHistoryStorageKey, readImportHistory, recordImportSimulation, type ImportSimulation } from '../../api/import-history'
import {
  importFields, importSources, importStatuses, previewImport,
  type ImportField, type ImportPreview, type ImportSource, type ImportStatus,
} from './preview'
import './imports.css'
import { maxFileBytes, parseLocalImport, type CsvDelimiter } from './local-source'

const filters = [
  { id: 'all', label: 'Todas' },
  { id: 'valid', label: 'Válidas' },
  { id: 'duplicate', label: 'Duplicadas' },
  { id: 'invalid', label: 'Inválidas' },
] as const

const badgeTones = { valid: 'green', duplicate: 'blue', invalid: 'neutral' } as const

function PreviewTable({ preview, filter }: { preview: ImportPreview; filter: 'all' | ImportStatus }) {
  const rows = filter === 'all' ? preview.rows : preview.rows.filter(row => row.status === filter)
  if (!rows.length) return <Empty title="Nenhuma linha neste filtro" description="Escolha outro filtro para revisar a prévia." />

  return <div className="table-scroll" role="region" tabIndex={0} aria-label="Linhas da prévia">
    <table>
      <thead><tr>
        <th scope="col">Linha</th>
        <th scope="col">Código</th>
        <th scope="col">Nome</th>
        <th scope="col">Descrição</th>
        <th scope="col">Situação</th>
        <th scope="col">Validação</th>
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.number}>
        <td>{row.number}</td>
        <td>{row.values.code || '—'}</td>
        <td>{row.values.name || '—'}</td>
        <td>{row.values.description || '—'}</td>
        <td><Badge tone={badgeTones[row.status]}>{importStatuses[row.status]}</Badge></td>
        <td>{row.note || '—'}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

function ImportHistory({ history, timeZone }: { history: ImportSimulation[]; timeZone: string }) {
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone })
  return <section className="panel" aria-labelledby="import-history-title">
    <div className="panel-heading"><div>
      <h2 id="import-history-title">Histórico de simulações</h2>
      <p>Últimas 50 simulações registradas neste navegador.</p>
    </div></div>
    {history.length ? <div className="table-scroll" role="region" tabIndex={0} aria-labelledby="import-history-title">
      <table>
        <thead><tr>
          <th scope="col">Origem</th><th scope="col">Responsável</th><th scope="col">Data</th>
          <th scope="col">Válidas</th><th scope="col">Duplicadas</th><th scope="col">Inválidas</th>
        </tr></thead>
        <tbody>{history.map(entry => <tr key={entry.id}>
          <td><strong>{entry.sourceLabel}</strong></td>
          <td>{entry.actorName}</td>
          <td><time dateTime={entry.createdAt}>{date.format(new Date(entry.createdAt))}</time></td>
          <td>{entry.summary.valid}</td><td>{entry.summary.duplicate}</td><td>{entry.summary.invalid}</td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title="Nenhuma simulação registrada" description="Gere uma prévia e registre o resultado para consultá-lo aqui." />}
  </section>
}

export function Imports() {
  const { state, user, can } = useApp()
  const [source, setSource] = useState(importSources[0])
  const [mapping, setMapping] = useState(source.defaultMapping)
  const [mappingError, setMappingError] = useState<unknown>()
  const [preview, setPreview] = useState<ImportPreview>()
  const [filter, setFilter] = useState<'all' | ImportStatus>('all')
  const [history, setHistory] = useState(() => readImportHistory(window.localStorage))
  const [saveError, setSaveError] = useState<unknown>()
  const [recordStatus, setRecordStatus] = useState<'idle' | 'saving' | 'recorded'>('idle')
  const [delimiter, setDelimiter] = useState<CsvDelimiter>(';')
  const [fileError, setFileError] = useState<unknown>()
  const [fileName, setFileName] = useState('')
  const [loadingFile, setLoadingFile] = useState(false)
  const previewTitle = useRef<HTMLHeadingElement>(null)
  const saving = recordStatus === 'saving'
  const canRecord = can('importacoes', 'create')

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === importHistoryStorageKey || event.key === null) {
        setHistory(readImportHistory(window.localStorage))
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  useEffect(() => {
    if (preview) previewTitle.current?.focus()
  }, [preview])

  function chooseSource(next: ImportSource) {
    setSource(next)
    setMapping(next.defaultMapping)
    setMappingError(undefined)
    setPreview(undefined)
  }

  async function openLocalFile(file: File) {
    setFileError(undefined)
    setLoadingFile(true)
    try {
      const format = file.name.split('.').at(-1)?.toLowerCase()
      if (format !== 'csv' && format !== 'json') throw new Error('Escolha um arquivo CSV ou JSON.')
      if (file.size > maxFileBytes) throw new Error('Use um arquivo de até 1 MB.')
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      const codes = can('organization', 'read') ? state.org.map(unit => unit.code) : []
      chooseSource(parseLocalImport(text, format, delimiter, codes))
      setFileName(file.name)
    } catch (error) {
      setFileError(error instanceof TypeError ? new Error('Salve o arquivo com codificação UTF-8.') : error)
    } finally { setLoadingFile(false) }
  }

  function changeMapping(field: ImportField, value: string) {
    setMapping(current => ({ ...current, [field]: value }))
    setMappingError(undefined)
    setPreview(undefined)
  }

  function generatePreview(event: FormEvent) {
    event.preventDefault()
    try {
      setPreview(previewImport(source, mapping))
      setMappingError(undefined)
      setSaveError(undefined)
      setRecordStatus('idle')
      setFilter('all')
    } catch (error) {
      setMappingError(error)
    }
  }

  async function record() {
    if (!preview || !canRecord || recordStatus !== 'idle') return
    setRecordStatus('saving')
    setSaveError(undefined)
    try {
      const entries = await recordImportSimulation(window.localStorage, {
        sourceLabel: source.label, actorName: user.name, summary: preview.summary,
      })
      setHistory(entries)
      setRecordStatus('recorded')
    } catch (error) {
      setSaveError(error)
      setRecordStatus('idle')
    }
  }

  return <div className="page-stack">
    <PageHeading title="Importações e Integrações"
      description="Teste o mapeamento e a validação com dados fictícios. Os resultados das simulações ficam neste navegador."
      action={<Badge tone="blue">Demonstração</Badge>} />
    <div className="import-setup">
      <section className="panel" aria-labelledby="import-source-title">
        <div className="panel-heading"><div>
          <h2 id="import-source-title">Escolher origem</h2>
          <p>Selecione um conjunto de registros de exemplo.</p>
        </div></div>
        <fieldset className="form-body import-sources" disabled={saving || loadingFile}>
          <legend className="sr-only">Exemplos de origem</legend>
          {importSources.map(item => {
            const Icon = item.id === 'unidades-csv' ? FileSpreadsheet : FileJson
            return <label key={item.id} className="import-source">
              <input type="radio" name="import-source" checked={source.id === item.id} onChange={() => chooseSource(item)}
                aria-labelledby={`import-source-${item.id}`} aria-describedby={`import-description-${item.id}`} />
              <span className="tile-icon tile-blue" aria-hidden="true"><Icon size={18} /></span>
              <span className="import-source-label">
                <strong id={`import-source-${item.id}`}>{item.label}</strong>
                <small id={`import-description-${item.id}`}>{item.detail}</small>
              </span>
            </label>
          })}
        </fieldset>
        <fieldset className="form-body import-file" disabled={saving || loadingFile}>
          <legend className="sr-only">Arquivo local</legend>
          <p className="muted">Use um arquivo fictício em UTF-8. A prévia lê os dados neste navegador.</p>
          <Field label="Separador CSV"><select value={delimiter} onChange={event => setDelimiter(event.target.value as CsvDelimiter)}>
            <option value=";">Ponto e vírgula</option><option value=",">Vírgula</option><option value={'\t'}>Tabulação</option>
          </select></Field>
          <Field label="Abrir CSV ou JSON"><input type="file" accept=".csv,.json" onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void openLocalFile(file)
          }} /></Field>
          {loadingFile && <p role="status">Lendo arquivo…</p>}
          {source.id === 'local-file' && <p className="import-filename">Origem selecionada · {fileName}</p>}
          <ErrorText error={fileError} />
        </fieldset>
      </section>

      <section className="panel" aria-labelledby="import-mapping-title">
        <div className="panel-heading"><div>
          <h2 id="import-mapping-title">Mapear colunas</h2>
          <p>Relacione as colunas da origem aos campos do destino fictício.</p>
        </div></div>
        <form onSubmit={generatePreview}>
          <fieldset className="form-body" disabled={saving || loadingFile}>
            <legend className="sr-only">Campos de destino</legend>
            <div className="form-grid">
              {importFields.map(field => <Field key={field.id} label={`${field.label}${field.required ? ' (obrigatório)' : ' (opcional)'}`}>
                <select value={mapping[field.id]} onChange={event => changeMapping(field.id, event.target.value)}
                  aria-required={field.required || undefined}>
                  <option value="">{field.required ? 'Selecione uma coluna' : 'Ignorar campo'}</option>
                  {source.columns.map(column => <option value={column} key={column}>{column}</option>)}
                </select>
              </Field>)}
            </div>
            <ErrorText error={mappingError} />
            <div><Button type="submit">Gerar prévia</Button></div>
          </fieldset>
        </form>
      </section>
    </div>

    {preview && <section className="panel" aria-labelledby="import-preview-title">
      <div className="panel-heading"><div>
        <h2 id="import-preview-title" tabIndex={-1} ref={previewTitle}>Prévia da simulação</h2>
        <p>{source.label} · {preview.rows.length} registros analisados</p>
      </div></div>
      <dl className="import-summary" aria-label="Resumo da validação">
        {filters.map(item => item.id === 'all' ? null : <div key={item.id}>
          <dt>{item.label}</dt><dd>{preview.summary[item.id]}</dd>
        </div>)}
      </dl>
      <div className="table-tools">
        <div className="tabs" role="group" aria-label="Filtrar linhas da prévia">
          {filters.map(item => <button type="button" key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}
        </div>
      </div>
      <PreviewTable preview={preview} filter={filter} />
      <div className="import-record form-body">
        {canRecord && recordStatus !== 'recorded' && <div>
          <Button type="button" onClick={() => void record()} disabled={saving}>
            {saving ? 'Registrando…' : 'Registrar simulação'}
          </Button>
        </div>}
        {recordStatus === 'recorded' && <Notice>Simulação registrada no histórico local.</Notice>}
        <ErrorText error={saveError} />
      </div>
    </section>}

    <ImportHistory history={history} timeZone={state.settings.timeZone} />
  </div>
}
