import type { AreaId } from './catalog'

export const recordStatuses = ['draft', 'tracking', 'closed'] as const
export const projectHoursBook = 'projetos.horas'
export type RecordStatus = (typeof recordStatuses)[number]
type Book = {
  title: string
  kinds: readonly string[]
  description: string
  date: string
  reference?: string
  number?: 'hours' | 'quantity' | 'money' | 'percent'
  publication?: boolean
}

export const books = {
  financeiro: { title: 'Financeiro', kinds: ['Conta a pagar', 'Conta a receber'], description: 'Acompanhe lançamentos por categoria, vencimento e situação.', date: 'Vencimento', reference: 'Contraparte', number: 'money' },
  comercial: { title: 'Comercial e CRM', kinds: ['Oportunidade', 'Proposta', 'Contato'], description: 'Organize oportunidades, propostas e próximos contatos.', date: 'Próximo contato', reference: 'Empresa ou contato', number: 'money' },
  contratos: { title: 'Contratos', kinds: ['Prestação de serviço', 'Fornecimento', 'Aditivo'], description: 'Registre referências e prazos dos contratos de exemplo.', date: 'Fim da vigência', reference: 'Referência contratual', number: 'money' },
  compras: { title: 'Compras e Fornecedores', kinds: ['Solicitação de compra', 'Cotação', 'Fornecedor'], description: 'Acompanhe demandas de compra, orçamentos e fornecedores.', date: 'Data de referência', reference: 'Fornecedor', number: 'money' },
  'rh-dp': { title: 'RH e DP', kinds: ['Colaborador', 'Admissão', 'Férias', 'Benefício'], description: 'Organize registros de pessoas e atividades de Departamento Pessoal.', date: 'Data de referência', reference: 'Referência' },
  documentos: { title: 'Central de documentos', kinds: ['Guia', 'Modelo', 'Política'], description: 'Cadastre, publique e consulte documentos de texto.', date: 'Revisão prevista', reference: 'Versão', publication: true },
  conhecimento: { title: 'Comunicados internos', kinds: ['Comunicado', 'Orientação', 'Evento'], description: 'Redija e publique avisos para as contas com acesso à central.', date: 'Data do comunicado', publication: true },
  'projetos.horas': { title: 'Apontamentos de horas', kinds: ['Atividade', 'Reunião', 'Revisão'], description: 'Registre o tempo dedicado ao projeto.', date: 'Data do apontamento', number: 'hours' },
  'projetos.medicoes': { title: 'Medições', kinds: ['Entrega', 'Serviço'], description: 'Acompanhe quantidades e referências das entregas.', date: 'Data da medição', reference: 'Unidade de medida', number: 'quantity' },
  'projetos.custos': { title: 'Custos', kinds: ['Serviço', 'Material', 'Outros'], description: 'Registre custos de exemplo vinculados ao projeto.', date: 'Data do custo', reference: 'Referência do custo', number: 'money' },
  'projetos.faturamento': { title: 'Faturamento', kinds: ['Previsão', 'Registro demonstrativo'], description: 'Acompanhe previsões e referências de faturamento.', date: 'Data de referência', reference: 'Referência do faturamento', number: 'money' },
  'relatorios.metas': { title: 'Metas', kinds: ['Conclusão de tarefas', 'Acompanhamento geral'], description: 'Cadastre metas. A meta de tarefas usa o progresso dos projetos ativos e visíveis para a conta.', date: 'Data-alvo', reference: 'Indicador', number: 'percent' },
} as const satisfies Record<string, Book>

export type BookId = keyof typeof books
export const bookIds = Object.keys(books) as BookId[]
export const workspaceBooks = ['financeiro', 'comercial', 'contratos', 'compras', 'rh-dp', 'documentos', 'conhecimento'] as const
export const projectBooks = [projectHoursBook, 'projetos.medicoes', 'projetos.custos', 'projetos.faturamento'] as const

export function bookDefinition(id: BookId): Book {
  return books[id]
}

export function bookArea(book: BookId): AreaId {
  if (book.startsWith('projetos.')) return 'projetos'
  return book === 'relatorios.metas' ? 'relatorios' : book as typeof workspaceBooks[number]
}

export function bookResource(book: BookId) {
  return book === 'financeiro' ? 'financeiro.lancamentos' : book
}

export function bookStatuses(book: BookId): Record<RecordStatus, string> {
  return bookDefinition(book).publication
    ? { draft: 'Rascunho', tracking: 'Publicado', closed: 'Arquivado' }
    : { draft: 'Rascunho', tracking: 'Em acompanhamento', closed: 'Encerrado' }
}

export const numberLabels = { hours: 'Horas', quantity: 'Quantidade', money: 'Valor (R$)', percent: 'Meta (%)' } as const
