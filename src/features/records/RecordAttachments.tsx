import { useQuery } from '@tanstack/react-query'
import { Download, Paperclip, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useDemoMutation } from '../../api/client'
import { pilotClient } from '../../api/pilot-client'
import { attachmentListSchema, attachmentMaxBytes, attachmentTypes, type AttachmentUpload } from '../../domain/attachments'
import { Button, ErrorText, IconButton } from '../../ui/components'

const size = (bytes: number) => bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`

function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'))
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.readAsDataURL(file)
  })
}

/** Anexos de um registro no piloto. As permissões vêm do próprio registro. */
export function RecordAttachments({ recordId }: { recordId: string }) {
  const key = ['attachments', recordId] as const
  const input = useRef<HTMLInputElement>(null)
  const [issue, setIssue] = useState('')
  const list = useQuery({
    queryKey: key, networkMode: 'always',
    queryFn: () => pilotClient.readJson(`records/${encodeURIComponent(recordId)}/attachments`, attachmentListSchema, 'os anexos'),
  })
  const upload = useDemoMutation((file: AttachmentUpload) =>
    pilotClient.write(`records/${encodeURIComponent(recordId)}/attachments`, 'POST', file), [key])
  const remove = useDemoMutation((id: string) => pilotClient.write(`attachments/${encodeURIComponent(id)}`, 'DELETE', undefined), [key])

  async function choose(file?: File) {
    setIssue('')
    if (!file) return
    if (!(file.type in attachmentTypes)) return setIssue('Tipo de arquivo não aceito. Use PDF, imagem, texto, CSV, Word ou Excel.')
    if (file.size > attachmentMaxBytes) return setIssue('Envie um arquivo de até 1 MB.')
    upload.mutate({ fileName: file.name, contentType: file.type as AttachmentUpload['contentType'], data: await toBase64(file) })
    if (input.current) input.current.value = ''
  }

  if (!list.data) return <ErrorText error={list.error} />
  return <section className="page-stack" aria-label="Anexos">
    <h3 className="record-section-title"><Paperclip size={16} /> Anexos</h3>
    {list.data.attachments.length ? <ul className="activity-list">{list.data.attachments.map(file => <li key={file.id}>
      <span><strong>{file.fileName}</strong><small>{size(file.sizeBytes)} · {file.uploadedBy}</small></span>
      <span className="row-actions">
        <a className="icon-button" href={`/api/pilot/attachments/${encodeURIComponent(file.id)}`} aria-label={`Baixar ${file.fileName}`}
          title={`Baixar ${file.fileName}`}><Download size={16} /></a>
        {list.data.canUpload && <IconButton label={`Remover ${file.fileName}`} disabled={remove.isPending}
          onClick={() => remove.mutate(file.id)}><Trash2 size={16} /></IconButton>}
      </span>
    </li>)}</ul> : <p className="muted">Nenhum anexo.</p>}
    <ErrorText error={issue || upload.error || remove.error} />
    {list.data.canUpload && <>
      <input ref={input} type="file" hidden accept={Object.keys(attachmentTypes).join(',')} onChange={event => void choose(event.target.files?.[0])} />
      <Button variant="outline" disabled={upload.isPending} onClick={() => input.current?.click()}>
        <Paperclip size={16} /> {upload.isPending ? 'Enviando…' : 'Anexar arquivo'}
      </Button>
    </>}
  </section>
}
