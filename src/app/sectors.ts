import { bookDefinition, type BookId } from '../domain/books'
import { areas, isAvailableArea } from '../domain/catalog'
import type { WorkspaceState } from '../domain/model'
import { canReadProjectBook } from '../domain/work-records'
import type { WorkspaceContext } from './context'
import type { NavItem } from './navigation'

type Operation = { id: string; name?: string; slug?: string; kind?: string; projectBook?: BookId; icon?: NavItem['icon'] }
type Subdivision = { name?: string; operations: Operation[] }
type Group = { id: string; name: string; icon: NavItem['icon']; subdivisions: Subdivision[] }
export type SectorOperation = NavItem & Operation
export type VisibleGroup = Omit<Group, 'subdivisions'> & { subdivisions: { name?: string; operations: SectorOperation[] }[] }

const page = (id: string, name?: string): Operation => ({ id, name })
const record = (id: string, slug: string, name: string, kind: string): Operation => ({ id, slug, name, kind })
const projectRecord = (book: BookId, name = bookDefinition(book).title): Operation => ({
  id: 'projetos', slug: book.slice('projetos.'.length), name, projectBook: book,
})
const subdivision = (name: string, ...operations: Operation[]): Subdivision => ({ name, operations })

export const settingsGroupId = 'configuracoes'
export const financeGroupId = 'financeiro'
export const rhDpGroupId = 'recursos-humanos-dp'

/** Operações por setor. Só entram áreas com funcionalidade real; as que dependem de levantamento ficam fora do menu. */
const groupOrder: Group[] = [
  { id: 'produto-tecnologia', name: 'Produto e Tecnologia', icon: 'code', subdivisions: [
    subdivision('Engenharia/Dev', page('projetos', 'Lista de projetos'), page('tarefas'), projectRecord('projetos.horas')),
    subdivision('Dados', page('importacoes')),
  ] },
  { id: 'comercial', name: 'Comercial (Vendas)', icon: 'handshake', subdivisions: [
    subdivision('Pré-vendas (SDR/BDR)', record('comercial', 'contatos', 'Contatos', 'Contato'),
      record('comercial', 'oportunidades', 'Oportunidades', 'Oportunidade')),
    subdivision('Closers', record('comercial', 'propostas', 'Propostas', 'Proposta')),
  ] },
  { id: financeGroupId, name: 'Financeiro', icon: 'wallet', subdivisions: [
    subdivision('Gestão financeira',
      { id: 'financeiro', name: 'Visão geral (Fluxo de caixa)', icon: 'home' },
      { id: 'financeiro', slug: 'todos-os-lancamentos', name: 'Todos os lançamentos', kind: 'todos-os-lancamentos', icon: 'receipt' },
      { id: 'financeiro', slug: 'contas-a-pagar', name: 'Contas a pagar', kind: 'contas-a-pagar', icon: 'outflow' },
      { id: 'financeiro', slug: 'contas-a-receber', name: 'Contas a receber', kind: 'contas-a-receber', icon: 'inflow' },
      { id: 'financeiro', slug: 'conciliacao-bancaria', name: 'Conciliação bancária', kind: 'conciliacao-bancaria', icon: 'bank' },
      { id: 'financeiro', slug: 'centros-custo-categorias', name: 'Centros de custo e categorias', kind: 'centros-custo-categorias', icon: 'tags' },
    ),
    subdivision('Faturamento', projectRecord('projetos.faturamento', 'Previsões de faturamento')),
    subdivision('Controladoria (FP&A)', page('relatorios')),
  ] },
  { id: rhDpGroupId, name: 'Recursos Humanos e DP', icon: 'people', subdivisions: [
    subdivision('Departamento Pessoal (DP)',
      { id: 'rh-dp', name: 'Visão geral', icon: 'home' },
      { id: 'rh-dp', slug: 'colaboradores', name: 'Colaboradores', kind: 'colaboradores', icon: 'people' },
      { id: 'rh-dp', slug: 'admissoes', name: 'Admissões', kind: 'admissoes', icon: 'onboarding' },
      { id: 'rh-dp', slug: 'ferias', name: 'Férias e ausências', kind: 'ferias', icon: 'calendar' },
      { id: 'rh-dp', slug: 'folha-nf', name: 'Folha e notas fiscais (PJ)', kind: 'folha-nf', icon: 'receipt' },
      { id: 'rh-dp', slug: 'desligamentos', name: 'Desligamentos', kind: 'desligamentos', icon: 'offboarding' },
    ),
    subdivision('Cultura e DHO', page('portal'), page('conhecimento', 'Comunicados internos')),
  ] },
  { id: 'juridico-compliance', name: 'Jurídico e Compliance', icon: 'scale', subdivisions: [
    subdivision('Contratos', record('contratos', 'servicos', 'Prestação de serviços', 'Prestação de serviço'),
      record('contratos', 'fornecimento', 'Fornecimento', 'Fornecimento'), record('contratos', 'aditivos', 'Aditivos', 'Aditivo')),
  ] },
  { id: 'administrativo-operacoes', name: 'Administrativo e Operações', icon: 'briefcase', subdivisions: [
    subdivision('Compras (Procurement)', record('compras', 'solicitacoes', 'Solicitações de compra', 'Solicitação de compra'),
      record('compras', 'cotacoes', 'Cotações', 'Cotação'), record('compras', 'fornecedores', 'Fornecedores', 'Fornecedor')),
    subdivision('Operações internas', page('solicitacoes'), page('approvals'), page('documentos', 'Central de documentos'),
      projectRecord('projetos.medicoes'), projectRecord('projetos.custos')),
  ] },
  { id: settingsGroupId, name: 'Configurações', icon: 'settings', subdivisions: [
    { operations: [
      { id: 'settings', name: 'Preferências gerais', icon: 'sliders' },
      { id: 'settings', slug: 'empresa', name: 'Empresa', icon: 'company' },
      { id: 'settings', slug: 'integracoes', name: 'Integrações', icon: 'plug' },
      { id: 'settings', slug: 'lgpd', name: 'LGPD', icon: 'lgpd' },
      { id: 'settings', slug: 'disponibilidade', name: 'Áreas e operações', icon: 'layers' },
      page('organization'),
      page('users'),
      page('profiles'),
      page('audit'),
    ] },
  ] },
]

export function groupOperations(group: VisibleGroup) {
  return group.subdivisions.flatMap(subdivision => subdivision.operations)
}

export function configurableAreas() {
  const seen = new Set<string>()
  const groups = groupOrder.flatMap(group => {
    const groupAreas = group.subdivisions.flatMap(subdivision => subdivision.operations.flatMap(operation => {
      if (seen.has(operation.id)) return []
      const area = areas.find(item => item.id === operation.id)
      if (!area) return []
      seen.add(area.id)
      return [area]
    }))
    return groupAreas.length ? [{ name: group.name, areas: groupAreas }] : []
  })
  const additional = areas.filter(area => !seen.has(area.id) && isAvailableArea(area.id))
  return additional.length ? [...groups, { name: 'Outras áreas', areas: additional }] : groups
}

export function visibleGroups(links: NavItem[], state: WorkspaceState, can: WorkspaceContext['can']): VisibleGroup[] {
  const allowed = new Map(links.map(link => [link.id, link]))
  const projects = state.org.filter(unit => unit.type === 'project')
  return groupOrder.flatMap(group => {
    const subdivisions = group.subdivisions.flatMap(subdivision => {
      const operations = subdivision.operations.flatMap(operation => {
        const link = allowed.get(operation.id)
        if (!link) return []
        const book = operation.projectBook
        if (book && !can(book, 'read') && !projects.some(project => canReadProjectBook(state, can, project.id, book))) return []
        const path = operation.slug ? `${link.path}?${new URLSearchParams({ operacao: operation.slug })}` : link.path
        return [{ ...link, ...operation, name: operation.name ?? link.name, icon: operation.icon ?? link.icon, path }]
      })
      return operations.length ? [{ ...subdivision, operations }] : []
    })
    return subdivisions.length ? [{ ...group, subdivisions }] : []
  })
}

export function currentGroup(groups: VisibleGroup[], pathname: string, search: string) {
  const slug = new URLSearchParams(search).get('operacao')
  const matches = groups.flatMap(group => groupOperations(group).flatMap(operation => {
    const [base, query] = operation.path.split('?')
    const matched = base === pathname || (base !== '/' && pathname.startsWith(`${base}/`))
    return matched ? [{ group, operation, slug: new URLSearchParams(query).get('operacao') }] : []
  }))
  return matches.find(item => item.slug === slug) ?? (matches[0] && { group: matches[0].group, operation: undefined })
}
