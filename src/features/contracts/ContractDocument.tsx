import { Fragment } from 'react'
import { clauseHeading, paragraphPieces, paragraphs, parseTemplate, variableLabel, type Paragraph } from '../../domain/contractTemplate'

/** Trecho de cada seção na folha; o editor rola a pré-visualização até a seção em edição. */
export type DocumentSection = 'titulo' | 'preambulo' | `clausula-${number}` | 'encerramento' | 'assinaturas'

type Fill = { values: Record<string, string>; blanks: boolean }

function Pieces({ paragraph, values, blanks }: Fill & { paragraph: Paragraph }) {
  return <>{paragraph.pieces.map((piece, index) => {
    let content
    if (piece.kind === 'text') content = piece.text
    else if (values[piece.name]?.trim()) content = values[piece.name]
    else content = blanks ? <mark className="paper-blank" title={`{{${piece.name}}}`}>{variableLabel(piece.name)}</mark> : `{{${piece.name}}}`
    return <Fragment key={index}>{piece.bold ? <strong>{content}</strong> : content}</Fragment>
  })}</>
}

function Text({ text, ...fill }: Fill & { text: string }) {
  return <>{paragraphs(text).map((paragraph, index) =>
    <p key={index} className={paragraph.item ? 'paper-item' : undefined}><Pieces paragraph={paragraph} {...fill} /></p>)}</>
}

/**
 * A folha do contrato: a mesma na pré-visualização do modelo e na leitura do contrato emitido.
 * `blanks` mostra as variáveis sem valor como marcação amarela ("falta preencher").
 */
export function ContractDocument({ content, values = {}, blanks = false, focus }: {
  content: string; values?: Record<string, string>; blanks?: boolean; focus?: DocumentSection | null
}) {
  const draft = parseTemplate(content)
  const fill = { values, blanks }
  const inline = (text: string) => <Pieces paragraph={paragraphPieces(text)} {...fill} />
  const section = (id: DocumentSection) => ({ 'data-secao': id, className: `paper-section${focus === id ? ' paper-focus' : ''}` })
  return <article className="paper">
    <div {...section('titulo')}>
      {draft.title ? <h1>{inline(draft.title)}</h1> : blanks && <h1 className="paper-placeholder">Título do documento</h1>}
    </div>
    <div {...section('preambulo')}><Text text={draft.preamble} {...fill} /></div>
    {draft.clauses.map((item, index) => <div key={index} {...section(`clausula-${index}`)}>
      <h2>{inline(clauseHeading(index + 1, item.title, draft.numbered) || `Cláusula ${index + 1}`)}</h2>
      <Text text={item.text} {...fill} />
    </div>)}
    <div {...section('encerramento')}><Text text={draft.closing} {...fill} /></div>
    {draft.signatures.length > 0 && <div {...section('assinaturas')}><div className="paper-signatures">
      {draft.signatures.map((item, index) => <div key={index}>
        <span aria-hidden="true" />
        <strong>{item.name ? inline(item.name) : ' '}</strong>
        <small>{item.role}</small>
      </div>)}
    </div></div>}
  </article>
}
