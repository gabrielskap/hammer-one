import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../../app/context'
import { useWorkspaceMutation } from '../../api/client'
import { apiClient } from '../../api/http-client'
import { importLimits, type ImportBatchInput } from '../../domain/imports'
import { orgTypes, parentTypes, type WorkspaceState } from '../../domain/model'
import { Badge, Button, Empty, ErrorText, Field, Notice, PageHeading } from '../../ui/components'
import { Select } from '../../ui/Select'
import {
  emptyImportSource, importFields, importStatuses, previewImport,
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

type ImportBatch = NonNullable<WorkspaceState['importHistory']>[number]

function ImportHistory({ history, timeZone }: { history: ImportBatch[]; timeZone: string }) {
  const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone })
  return <section className="panel" aria-labelledby="import-history-title">
    <div className="panel-heading"><div>
      <h2 id="import-history-title">Histórico de importações</h2>
      <p>Últimos 50 lotes registrados no servidor.</p>
    </div></div>
    {history.length ? <div className="table-scroll" role="region" tabIndex={0} aria-labelledby="import-history-title">
      <table>
        <thead><tr>
          <th scope="col">Origem</th><th scope="col">Responsável</th><th scope="col">Data</th>
          <th scope="col">Importadas</th><th scope="col">Duplicadas</th><th scope="col">Inválidas</th>
        </tr></thead>
        <tbody>{history.map(entry => <tr key={entry.id}>
          <td><strong>{entry.sourceLabel}</strong></td>
          <td>{entry.actorName}</td>
          <td><time dateTime={entry.createdAt}>{date.format(new Date(entry.createdAt))}</time></td>
          <td>{entry.summary.valid}</td><td>{entry.summary.duplicate}</td><td>{entry.summary.invalid}</td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title="Nenhuma importação registrada" description="Os lotes gravados aparecem aqui." />}
  </section>
}

export function Imports() {
  const { state, can } = useApp()
  const canImportUnits = can('importacoes.unidades', 'read') && can('importacoes.unidades', 'create')
  const [source, setSource] = useState(emptyImportSource)
  const [mapping, setMapping] = useState(source.defaultMapping)
  const [mappingError, setMappingError] = useState<unknown>()
  const [preview, setPreview] = useState<ImportPreview>()
  const [filter, setFilter] = useState<'all' | ImportStatus>('all')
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
  const execute = useWorkspaceMutation(apiClient.executeImport)
  const previewTitle = useRef<HTMLHeadingElement>(null)
  const saving = recordStatus === 'saving'
  const canRecord = can('importacoes', 'create') && can('importacoes', 'execute')
  const parents = state.org.filter(unit => unit.active && parentTypes[unitType].includes(unit.type))
  const targetSupported = destination === 'services' || (canImportUnits && parents.some(unit => unit.id === parentId))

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
      const codes = can('importacoes.unidades', 'read') ? state.org.map(unit => unit.code) : []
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
      if (source.id !== 'local-file') throw new Error('Abra um arquivo CSV ou JSON para gerar a prévia.')
      const codes = destination === 'units' ? state.org.map(unit => unit.code) : (state.serviceCatalog ?? []).map(service => service.code)
      setPreview(previewImport({ ...source, destinationCodes: codes }, mapping, importLimits[destination]))
      setMappingError(undefined)
      setSaveError(undefined)
      setRecordStatus('idle')
      setFilter('all')
    } catch (error) {
      setMappingError(error)
    }
  }

  async function record() {
    if (!preview || !canRecord || recordStatus !== 'idle' || !targetSupported) return
    setRecordStatus('saving')
    setSaveError(undefined)
    try {
      const common = { rows: preview.rows.map(row => row.values), format }
      const input: ImportBatchInput = destination === 'units' ? { ...common, destination, unitType, parentId } :
        { ...common, destination }
      setLastResult(await execute.mutateAsync(input))
      setRecordStatus('recorded')
    } catch (error) {
      setSaveError(error)
      setRecordStatus('idle')
    }
  }

  return <div className="page-stack">
    <PageHeading title="Importações e Integrações"
      description="Mapeie os campos do arquivo e revise a prévia antes de gravar registros no destino." />
    <div className="import-setup">
      <section className="panel" aria-labelledby="import-source-title">
        <div className="panel-heading"><div>
          <h2 id="import-source-title">Escolher origem</h2>
          <p>Escolha o arquivo de entrada.</p>
        </div></div>
        <fieldset className="form-body import-file" disabled={saving || loadingFile}>
          <legend className="sr-only">Arquivo local</legend>
          <p className="muted">Use um CSV ou JSON em UTF-8 com até 500 registros e 1 MB.</p>
          <Select label="Separador CSV" value={delimiter} onValueChange={nextValue => setDelimiter(nextValue as CsvDelimiter)}
            options={[{ value: ';', label: 'Ponto e vírgula' }, { value: ',', label: 'Vírgula' }, { value: '\t', label: 'Tabulação' }]} />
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
        <form noValidate onSubmit={generatePreview}>
          <fieldset className="form-body" disabled={saving || loadingFile}>
            <legend className="sr-only">Campos de destino</legend>
            <>
              <Select label="Destino" value={destination} onValueChange={nextValue => {
                setDestination(nextValue as ImportBatchInput['destination'])
                setPreview(undefined)
              }} searchable
                options={[
                  ...(canImportUnits ? [{ value: 'units', label: 'Unidades organizacionais' }] : []),
                  { value: 'services', label: 'Catálogo de serviços' },
                ]} />
              {destination === 'units' && <div className="form-grid">
                <Select label="Tipo de unidade" value={unitType} onValueChange={nextValue => {
                  setUnitType(nextValue as typeof unitType)
                  setParentId('')
                  setPreview(undefined)
                }}
                  options={(['branch', 'department', 'costCenter', 'position', 'team'] as const).map(type =>
 ({ value: type, label: orgTypes[type] }))} />
                <Select label="Unidade superior" value={parentId} onValueChange={nextValue => {
                  setParentId(nextValue)
                  setPreview(undefined)
                }} searchable
                  options={[{ value: '', label: 'Selecione' }, ...parents.map(unit => ({ value: unit.id, label: unit.name }))]} />
              </div>}
            </>
            <div className="form-grid">
              {source.id === 'local-file' && importFields.map(field => <Select
                key={field.id}
                label={`${field.label}${field.required ? ' (obrigatório)' : ' (opcional)'}`}
                value={mapping[field.id]}
                onValueChange={nextValue => changeMapping(field.id, nextValue)}
                required={field.required || undefined}
                searchable
                options={[
                  { value: '', label: field.required ? 'Selecione uma coluna' : 'Ignorar campo' },
                  ...source.columns.map(column => ({ value: column, label: column })),
                ]} />)}
            </div>
            <ErrorText error={mappingError} />
            <div><Button type="submit" disabled={source.id !== 'local-file' || !targetSupported}>Gerar prévia</Button></div>
          </fieldset>
        </form>
      </section>
    </div>

    {preview && <section className="panel" aria-labelledby="import-preview-title">
      <div className="panel-heading"><div>
        <h2 id="import-preview-title" tabIndex={-1} ref={previewTitle}>Prévia da importação</h2>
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
          <Button type="button" onClick={() => void record()} disabled={saving || !targetSupported}>
            {saving ? 'Importando…' : 'Confirmar importação'}
          </Button>
        </div>}
        {recordStatus === 'recorded' && lastResult && <Notice>
          {`Importação concluída. ${lastResult.valid} importadas, ${lastResult.duplicate} duplicadas e ${lastResult.invalid} inválidas.`}</Notice>}
        <ErrorText error={saveError} />
      </div>
    </section>}

    {Boolean(state.serviceCatalog?.length) && <section className="panel" aria-labelledby="services-title">
      <div className="panel-heading"><div><h2 id="services-title">Catálogo de serviços</h2><p>Serviços cadastrados por importação.</p></div></div>
      <div className="table-scroll" role="region" tabIndex={0} aria-labelledby="services-title"><table>
        <thead><tr><th scope="col">Código</th><th scope="col">Nome</th><th scope="col">Descrição</th></tr></thead>
        <tbody>{state.serviceCatalog?.map(service => <tr key={service.code}><td>{service.code}</td><td>{service.name}</td>
          <td>{service.description || '—'}</td></tr>)}</tbody>
      </table></div>
    </section>}
    <ImportHistory history={state.importHistory ?? []} timeZone={state.settings.timeZone} />
  </div>
}
