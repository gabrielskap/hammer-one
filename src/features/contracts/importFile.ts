// Lê o texto de um contrato de exemplo no navegador, sem enviar o arquivo a lugar nenhum.
//
// Só PDF com texto selecionável e Word (.docx): não há OCR, então PDF escaneado ou foto é recusado com explicação.
// As bibliotecas são carregadas só quando alguém importa um arquivo.

import type { SourceLine } from '../../domain/contractImport'

export const acceptedFiles = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const maxBytes = 20 * 1024 * 1024

export class ImportFileError extends Error {}

export async function readContractFile(file: File): Promise<{ lines: SourceLine[]; warnings: string[] }> {
  const name = file.name.toLowerCase()
  if (file.size > maxBytes) throw new ImportFileError('O arquivo passa de 20 MB. Envie uma versão menor do contrato.')
  if (name.endsWith('.doc')) throw new ImportFileError('Arquivos .doc antigos não são lidos. Abra no Word e salve como .docx (ou exporte em PDF).')
  let result: { lines: SourceLine[]; warnings: string[] }
  if (name.endsWith('.pdf') || file.type === 'application/pdf') result = await readPdf(file)
  else if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) result = await readDocx(file)
  else throw new ImportFileError('Formato não aceito. O arquivo deve estar em PDF ou Word (.docx).')
  const text = result.lines.map(line => line.text).join('').replace(/\s/g, '')
  if (text.length < 40) {
    throw new ImportFileError(name.endsWith('.pdf')
      ? 'Este PDF não tem texto selecionável (parece digitalizado ou é uma imagem). Use o PDF original gerado pelo editor de texto ou o arquivo Word.'
      : 'Não encontramos texto neste arquivo.')
  }
  return result
}

/* ------------------------------------------------------------------------- PDF --- */

type PdfItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean }

async function readPdf(file: File) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: false, disableFontFace: true })
  let document
  try {
    document = await task.promise
  } catch (error) {
    if ((error as { name?: string }).name === 'PasswordException') throw new ImportFileError('O PDF está protegido por senha. Remova a proteção e envie de novo.')
    throw new ImportFileError('Não foi possível abrir o PDF. Confira se o arquivo não está corrompido.')
  }
  const lines: SourceLine[] = []
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number)
    const { height: pageHeight } = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const items = (content.items as PdfItem[]).filter(item => 'str' in item && item.str.trim())
    // Agrupa os pedaços de texto por altura na página (mesma linha) e ordena de cima para baixo, da esquerda para a direita.
    const rows: { y: number; size: number; items: PdfItem[] }[] = []
    for (const item of items) {
      const y = item.transform[5], size = Math.abs(item.transform[3]) || item.height || 10
      const row = rows.find(candidate => Math.abs(candidate.y - y) <= Math.max(2, size * 0.45))
      if (row) row.items.push(item)
      else rows.push({ y, size, items: [item] })
    }
    rows.sort((a, b) => b.y - a.y)
    const deltas = rows.slice(1).map((row, index) => rows[index].y - row.y).filter(delta => delta > 0).sort((a, b) => a - b)
    const usual = deltas[Math.floor(deltas.length / 2)] ?? 14
    rows.forEach((row, index) => {
      row.items.sort((a, b) => a.transform[4] - b.transform[4])
      let text = ''
      let end = -Infinity
      for (const item of row.items) {
        const x = item.transform[4]
        const space = x - end
        if (text && space > Math.max(row.size * 2.5, 24)) text += '\t'
        else if (text && space > row.size * 0.12 && !text.endsWith(' ') && !item.str.startsWith(' ')) text += ' '
        text += item.str
        end = x + item.width
      }
      const previous = rows[index - 1]
      lines.push({
        text,
        page: number,
        gap: !previous || previous.y - row.y > usual * 1.45,
        edge: row.y > pageHeight * 0.92 ? 'top' : row.y < pageHeight * 0.07 ? 'bottom' : undefined,
      })
    })
    page.cleanup()
  }
  await task.destroy()
  return { lines, warnings: [] as string[] }
}

/* ------------------------------------------------------------------------ Word --- */

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

async function readDocx(file: File) {
  const { unzipSync, strFromU8 } = await import('fflate')
  let xml: string
  try {
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => entry.name === 'word/document.xml' })
    if (!files['word/document.xml']) throw new Error('sem documento')
    xml = strFromU8(files['word/document.xml'])
  } catch {
    throw new ImportFileError('Não foi possível abrir o arquivo Word. Confira se é um .docx válido.')
  }
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const lines: SourceLine[] = []
  let autoNumbering = false
  const on = (element: Element | undefined) => !!element && !/^(?:0|false|none)$/i.test(element.getAttributeNS(W, 'val') ?? '')
  for (const paragraph of Array.from(doc.getElementsByTagNameNS(W, 'p'))) {
    const style = paragraph.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') ?? ''
    if (paragraph.getElementsByTagNameNS(W, 'numPr').length) autoNumbering = true
    // Cada quebra de linha manual vira uma linha própria (blocos de assinatura costumam usar Shift+Enter).
    const parts: { text: string; bold: boolean }[][] = [[]]
    for (const run of Array.from(paragraph.getElementsByTagNameNS(W, 'r'))) {
      if (run.parentElement?.localName === 'del') continue
      const properties = run.getElementsByTagNameNS(W, 'rPr')[0]
      const bold = on(properties?.getElementsByTagNameNS(W, 'b')[0])
      for (const node of Array.from(run.children)) {
        if (node.localName === 't') parts[parts.length - 1].push({ text: node.textContent ?? '', bold })
        else if (node.localName === 'tab') parts[parts.length - 1].push({ text: '\t', bold: false })
        else if (node.localName === 'br' || node.localName === 'cr') parts.push([])
      }
    }
    const heading = /^(?:heading|t[íi]tulo|title)/i.test(style)
    for (const runs of parts) {
      const visible = runs.filter(run => run.text.trim())
      if (!visible.length) continue
      const allBold = visible.every(run => run.bold)
      // Negrito parcial vira **…**, mantendo os espaços de fora do negrito; trechos em negrito colados se juntam.
      const text = allBold ? runs.map(run => run.text).join('') : runs.map(run => {
        if (!run.bold || !run.text.trim()) return run.text
        const [, before, inner, after] = run.text.match(/^(\s*)(.*?)(\s*)$/)!
        return `${before}**${inner}**${after}`
      }).join('')
      lines.push({ text: text.replace(/\*\*(\s*)\*\*/g, '$1').replace(/ {2,}/g, ' '), complete: true, bold: allBold, heading })
    }
  }
  const warnings = autoNumbering ? ['O Word usa numeração automática em parte do texto, e esses números não vêm na importação. Confira a numeração dos itens.'] : []
  return { lines, warnings }
}
