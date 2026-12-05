import { FileJson, FileSpreadsheet } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../../app/context'
import { useDemoMutation } from '../../api/client'
import { pilotClient } from '../../api/pilot-client'
import { importLimits, type ImportBatchInput } from '../../domain/imports'
import { orgTypes, parentTypes } from '../../domain/model'
import { Badge, Button, Empty, ErrorText, Field, Notice, PageHeading } from '../../ui/components'
import { importHistoryStorageKey, readImportHistory, recordImportSimulation, type ImportSimulation } from '../../api/import-history'
import {
  importFields, importSources, importStatuses, previewImport,
  type ImportField, type ImportPreview, type ImportSource, type ImportStatus, type ImportSummary,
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

function ImportHistory({ history, timeZone, pilot }: { history: ImportSimulation[]; timeZone: string; pilot: boolean }) {
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone })
  return <section className="panel" aria-labelledby="import-history-title">
    <div className="panel-heading"><div>
      <h2 id="import-history-title">{pilot ? 'Histórico de importações' : 'Histórico de simulações'}</h2>
      <p>{pilot ? 'Últimos 50 lotes registrados no servidor.' : 'Últimas 50 simulações registradas neste navegador.'}</p>
    </div></div>
    {history.length ? <div className="table-scroll" role="region" tabIndex={0} aria-labelledby="import-history-title">
      <table>
        <thead><tr>
          <th scope="col">Origem</th><th scope="col">Responsável</th><th scope="col">Data</th>
          <th scope="col">{pilot ? 'Importadas' : 'Válidas'}</th><th scope="col">Duplicadas</th><th scope="col">Inválidas</th>
        </tr></thead>
        <tbody>{history.map(entry => <tr key={entry.id}>
          <td><strong>{entry.sourceLabel}</strong></td>
          <td>{entry.actorName}</td>
          <td><time dateTime={entry.createdAt}>{date.format(new Date(entry.createdAt))}</time></td>
          <td>{entry.summary.valid}</td><td>{entry.summary.duplicate}</td><td>{entry.summary.invalid}</td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title={pilot ? 'Nenhuma importação registrada' : 'Nenhuma simulação registrada'}
      description={pilot ? 'Os lotes gravados aparecem aqui.' : 'Gere uma prévia e registre o resultado para consultá-lo aqui.'} />}
  </section>
}

export function Imports() {
  const { state, user, can, mode } = useApp()
  const pilot = mode === 'pilot'
  const canImportUnits = can('organization', 'read') && can('organization', 'create')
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
  const [format, setFormat] = useState<'csv' | 'json'>('csv')
  const [destination, setDestination] = useState<ImportBatchInput['destination']>(canImportUnits ? 'units' : 'services')
  const [unitType, setUnitType] = useState<Extract<ImportBatchInput, { destination: 'units' }>['unitType']>('department')
  const [parentId, setParentId] = useState('')
  const [lastResult, setLastResult] = useState<ImportSummary>()
  const execute = useDemoMutation(pilotClient.executeImport)
  const previewTitle = useRef<HTMLHeadingElement>(null)
  const saving = recordStatus === 'saving'
  const canRecord = can('importacoes', 'create') && (!pilot || can('importacoes', 'execute'))
  const parents = state.org.filter(unit => unit.active && parentTypes[unitType].includes(unit.type))
  const targetSupported = destination === 'services' || (canImportUnits && parents.some(unit => unit.id === parentId))

  useEffect(() => {
    if (pilot) return
    function sync(event: StorageEvent) {
      if (event.key === importHistoryStorageKey || event.key === null) {
        setHistory(readImportHistory(window.localStorage))
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [pilot])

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
      setFormat(format)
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
      if (pilot && source.id !== 'local-file') throw new Error('Abra um arquivo CSV ou JSON para gerar a prévia.')
      const codes = destination === 'units' ? state.org.map(unit => unit.code) : (state.serviceCatalog ?? []).map(service => service.code)
      setPreview(previewImport(pilot ? { ...source, destinationCodes: codes } : source, mapping,
        pilot ? importLimits[destination] : undefined))
      setMappingError(undefined)
      setSaveError(undefined)
      setRecordStatus('idle')
      setFilter('all')
    } catch (error) {
      setMappingError(error)
    }
  }

  async function record() {
    if (!preview || !canRecord || recordStatus !== 'idle' || (pilot && !targetSupported)) return
    setRecordStatus('saving')
    setSaveError(undefined)
    try {
      if (pilot) {
        const common = { rows: preview.rows.map(row => row.values), format }
        const input: ImportBatchInput = destination === 'units' ? { ...common, destination, unitType, parentId } :
          { ...common, destination }
        setLastResult(await execute.mutateAsync(input))
      } else {
        const entries = await recordImportSimulation(window.localStorage, {
          sourceLabel: source.label, actorName: user.name, summary: preview.summary,
        })
        setHistory(entries)
      }
      setRecordStatus('recorded')
    } catch (error) {
      setSaveError(error)
      setRecordStatus('idle')
    }
  }

  return <div className="page-stack">
    <PageHeading title="Importações e Integrações"
      description={pilot ? 'Mapeie os campos do arquivo e revise a prévia antes de gravar registros no destino.' :
        'Teste o mapeamento e a validação com dados fictícios. Os resultados das simulações ficam neste navegador.'}
      action={pilot ? undefined : <Badge tone="blue">Demonstração</Badge>} />
    <div className="import-setup">
      <section className="panel" aria-labelledby="import-source-title">
        <div className="panel-heading"><div>
          <h2 id="import-source-title">Escolher origem</h2>
          <p>{pilot ? 'Escolha o arquivo de entrada.' : 'Selecione um conjunto de registros de exemplo.'}</p>
        </div></div>
        {!pilot && <fieldset className="form-body import-sources" disabled={saving || loadingFile}>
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
        </fieldset>}
        <fieldset className="form-body import-file" disabled={saving || loadingFile}>
          <legend className="sr-only">Arquivo local</legend>
          <p className="muted">{pilot ? 'Use um CSV ou JSON em UTF-8 com até 500 registros e 1 MB.' :
            'Use um arquivo fictício em UTF-8. A prévia lê os dados neste navegador.'}</p>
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
          <p>Relacione as colunas da origem aos campos do destino.</p>
        </div></div>
        <form onSubmit={generatePreview}>
          <fieldset className="form-body" disabled={saving || loadingFile}>
            <legend className="sr-only">Campos de destino</legend>
            {pilot && <>
              <Field label="Destino"><select value={destination} onChange={event => {
                setDestination(event.target.value as ImportBatchInput['destination'])
                setPreview(undefined)
              }}>
                {canImportUnits && <option value="units">Estrutura organizacional</option>}
                <option value="services">Catálogo de serviços</option>
              </select></Field>
              {destination === 'units' && <div className="form-grid">
                <Field label="Tipo de unidade"><select value={unitType} onChange={event => {
                  setUnitType(event.target.value as typeof unitType)
                  setParentId('')
                  setPreview(undefined)
                }}>{(['branch', 'department', 'costCenter', 'position', 'team'] as const).map(type =>
                  <option key={type} value={type}>{orgTypes[type]}</option>)}</select></Field>
                <Field label="Unidade superior"><select value={parentId} onChange={event => {
                  setParentId(event.target.value)
                  setPreview(undefined)
                }}><option value="">Selecione</option>{parents.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></Field>
              </div>}
            </>}
            <div className="form-grid">
              {(!pilot || source.id === 'local-file') && importFields.map(field => <Field key={field.id} label={`${field.label}${field.required ? ' (obrigatório)' : ' (opcional)'}`}>
                <select value={mapping[field.id]} onChange={event => changeMapping(field.id, event.target.value)}
                  aria-required={field.required || undefined}>
                  <option value="">{field.required ? 'Selecione uma coluna' : 'Ignorar campo'}</option>
                  {source.columns.map(column => <option value={column} key={column}>{column}</option>)}
                </select>
              </Field>)}
            </div>
            <ErrorText error={mappingError} />
            <div><Button type="submit" disabled={pilot && (source.id !== 'local-file' || !targetSupported)}>Gerar prévia</Button></div>
          </fieldset>
        </form>
      </section>
    </div>

    {preview && <section className="panel" aria-labelledby="import-preview-title">
      <div className="panel-heading"><div>
        <h2 id="import-preview-title" tabIndex={-1} ref={previewTitle}>{pilot ? 'Prévia da importação' : 'Prévia da simulação'}</h2>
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
          <Button type="button" onClick={() => void record()} disabled={saving || (pilot && !targetSupported)}>
            {saving ? 'Registrando…' : pilot ? 'Confirmar importação' : 'Registrar simulação'}
          </Button>
        </div>}
        {recordStatus === 'recorded' && <Notice>{pilot && lastResult ?
          `Importação concluída. ${lastResult.valid} importadas, ${lastResult.duplicate} duplicadas e ${lastResult.invalid} inválidas.` :
          'Simulação registrada no histórico local.'}</Notice>}
        <ErrorText error={saveError} />
      </div>
    </section>}

    {pilot && Boolean(state.serviceCatalog?.length) && <section className="panel" aria-labelledby="services-title">
      <div className="panel-heading"><div><h2 id="services-title">Catálogo de serviços</h2><p>Serviços cadastrados por importação.</p></div></div>
      <div className="table-scroll" role="region" tabIndex={0} aria-labelledby="services-title"><table>
        <thead><tr><th scope="col">Código</th><th scope="col">Nome</th><th scope="col">Descrição</th></tr></thead>
        <tbody>{state.serviceCatalog?.map(service => <tr key={service.code}><td>{service.code}</td><td>{service.name}</td>
          <td>{service.description || '—'}</td></tr>)}</tbody>
      </table></div>
    </section>}
    <ImportHistory history={pilot ? state.importHistory ?? [] : history} timeZone={state.settings.timeZone} pilot={pilot} />
  </div>
}
