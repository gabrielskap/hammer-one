import { bookDefinition, projectBooks, type BookId } from '../domain/books'
import { areas, isDemoArea, type AreaId } from '../domain/catalog'
import type { DemoState } from '../domain/model'
import { canReadProjectBook } from '../domain/work-records'
import type { WorkspaceContext } from './context'
import type { NavItem } from './navigation'

type Operation = { id: string; name?: string; slug?: string; kind?: string; projectBook?: BookId }
type Sector = { id: string; name: string; icon: NavItem['icon']; operations: Operation[] }
export type SectorOperation = NavItem & Operation & { planned?: boolean }
export type VisibleSector = Omit<Sector, 'operations'> & { operations: SectorOperation[] }

function recordOperations(id: string, rows: [slug: string, name: string, kind: string][]): Operation[] {
  return rows.map(([slug, name, kind]) => ({ id, slug, name, kind }))
}

function sector(id: AreaId, operations: Operation[], name?: string): Sector {
  const area = areas.find(item => item.id === id)!
  return { id, name: name ?? area.name, icon: area.icon, operations }
}

const plannedSectors = ['licitacoes', 'logistica', 'patrimonio', 'estoque', 'juridico', 'compliance', 'fiscal'] as const
const sectorOrder: Sector[] = [
  sector('financeiro', [
    { id: 'financeiro', name: 'Todos os lançamentos' },
    ...recordOperations('financeiro', [['contas-a-pagar', 'Contas a pagar', 'Conta a pagar'], ['contas-a-receber', 'Contas a receber', 'Conta a receber']]),
  ]),
  sector('rh-dp', [
    ...recordOperations('rh-dp', [['colaboradores', 'Colaboradores', 'Colaborador'], ['admissoes', 'Admissões', 'Admissão'],
      ['ferias', 'Férias', 'Férias'], ['beneficios', 'Benefícios', 'Benefício']]),
    { id: 'portal' },
  ], 'RH/DP'),
  sector('comercial', recordOperations('comercial', [['oportunidades', 'Oportunidades', 'Oportunidade'],
    ['propostas', 'Propostas', 'Proposta'], ['contatos', 'Contatos', 'Contato']]), 'Comercial'),
  sector('contratos', recordOperations('contratos', [['servicos', 'Prestação de serviços', 'Prestação de serviço'],
    ['fornecimento', 'Fornecimento', 'Fornecimento'], ['aditivos', 'Aditivos', 'Aditivo']])),
  sector('projetos', [
    { id: 'projetos', name: 'Lista de projetos' }, { id: 'tarefas' },
    ...projectBooks.map(book => ({ id: 'projetos', slug: book.slice('projetos.'.length), name: bookDefinition(book).title, projectBook: book })),
  ], 'Projetos'),
  sector('compras', recordOperations('compras', [['solicitacoes', 'Solicitações de compra', 'Solicitação de compra'],
    ['cotacoes', 'Cotações', 'Cotação'], ['fornecedores', 'Fornecedores', 'Fornecedor']])),
  sector('diretoria', [{ id: 'relatorios' }, { id: 'diretoria', name: 'Planejamento estratégico' }]),
  ...plannedSectors.map(id => sector(id, [{ id, name: 'Escopo do setor' }])),
  sector('ti', [{ id: 'importacoes' }, { id: 'ti', name: 'Escopo do setor' }, { id: 'automacoes' }, { id: 'assistente' }], 'TI e Integrações'),
  { id: 'servicos-internos', name: 'Serviços internos', icon: 'inbox', operations: [
    { id: 'solicitacoes' }, { id: 'approvals' }, { id: 'documentos', name: 'Central de documentos' },
    { id: 'conhecimento', name: 'Comunicados internos' }, { id: 'portais' },
  ] },
  { id: 'administracao', name: 'Administração', icon: 'settings', operations: [
    { id: 'users' }, { id: 'profiles' }, { id: 'organization' }, { id: 'audit' }, { id: 'settings' },
  ] },
]

export function visibleSectors(links: NavItem[], state: DemoState, can: WorkspaceContext['can']): VisibleSector[] {
  const allowed = new Map(links.map(link => [link.id, link]))
  const projects = state.org.filter(unit => unit.type === 'project')
  return sectorOrder.flatMap(group => {
    const operations = group.operations.flatMap(operation => {
      const link = allowed.get(operation.id)
      if (!link) return []
      const book = operation.projectBook
      if (book && !can(book, 'read') && !projects.some(project => canReadProjectBook(state, can, project.id, book))) return []
      const area = areas.find(item => item.id === operation.id)
      return [{ ...link, ...operation, name: operation.name ?? link.name,
        path: operation.slug ? `${link.path}?${new URLSearchParams({ operacao: operation.slug })}` : link.path,
        planned: area && !isDemoArea(area.id) }]
    })
    return operations.length ? [{ ...group, operations }] : []
  })
}

export function currentSector(sectors: VisibleSector[], pathname: string, search: string) {
  const slug = new URLSearchParams(search).get('operacao') ?? undefined
  for (const sector of sectors) {
    const pageOperations = sector.operations.filter(item => item.path.split('?')[0] === pathname)
    if (pageOperations.length) return { sector, operation: pageOperations.find(item => item.slug === slug) }
  }
}
