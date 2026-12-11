import { bookDefinition, type BookId } from '../domain/books'
import type { WorkspaceState } from '../domain/model'
import { canReadProjectBook } from '../domain/work-records'
import type { WorkspaceContext } from './context'
import type { NavItem } from './navigation'

type Operation = { id: string; name?: string; sidebarName?: string; slug?: string; kind?: string; projectBook?: BookId; icon?: NavItem['icon'] }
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
export const crmGroupId = 'comercial'
export const projectsGroupId = 'projetos'
export const purchasesGroupId = 'compras'

/** Operações por setor. Só entram áreas com funcionalidade real; as que dependem de levantamento ficam fora do menu. */
const groupOrder: Group[] = [
  { id: 'produto-tecnologia', name: 'Produto e Tecnologia', icon: 'code', subdivisions: [
    subdivision('Engenharia/Dev', page('tarefas')),
    subdivision('Dados', page('importacoes')),
  ] },
  { id: crmGroupId, name: 'Comercial e CRM', icon: 'handshake', subdivisions: [
    { operations: [
      { id: 'comercial', slug: 'visao-geral', name: 'Visão Geral', kind: 'visao-geral', icon: 'home' },
      { id: 'comercial', name: 'Funil de Vendas', icon: 'workflow' },
      { id: 'comercial', slug: 'clientes', name: 'Clientes e Contas', kind: 'clientes', icon: 'company' },
      { id: 'comercial', slug: 'propostas', name: 'Propostas Comerciais', kind: 'propostas', icon: 'file' },
      { id: 'comercial', slug: 'atividades', name: 'Atividades e Follow-ups', kind: 'atividades', icon: 'calendar' },
    ] },
  ] },
  { id: projectsGroupId, name: 'Projetos e Operações', icon: 'briefcase', subdivisions: [
    { operations: [
      { id: 'projetos', slug: 'visao-geral', name: 'Visão Geral', icon: 'home' },
      { id: 'projetos', name: 'Lista de projetos', sidebarName: 'Projetos', icon: 'briefcase' },
      { id: 'projetos', slug: 'tarefas', name: 'Tarefas e Entregas', icon: 'approvals' },
      { ...projectRecord('projetos.horas', 'Apontamento de Horas'), icon: 'calendar' },
      { id: 'projetos', slug: 'squads', name: 'Squads e Alocação', icon: 'people' },
    ] },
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
  { id: purchasesGroupId, name: 'Compras e Fornecedores', icon: 'cart', subdivisions: [
    { operations: [
      { id: 'compras', slug: 'visao-geral', kind: 'visao-geral', name: 'Visão Geral', icon: 'home' },
      { id: 'compras', name: 'Solicitações de Compra', icon: 'approvals' },
      { id: 'compras', slug: 'cotacoes', kind: 'cotacoes', name: 'Cotações e Comparativos', icon: 'tags' },
      { id: 'compras', slug: 'pedidos', kind: 'pedidos', name: 'Pedidos e Recebimento', icon: 'receipt' },
      { id: 'compras', slug: 'fornecedores', kind: 'fornecedores', name: 'Fornecedores', icon: 'company' },
    ] },
  ] },
  { id: 'administrativo-operacoes', name: 'Administrativo e Operações', icon: 'briefcase', subdivisions: [
    subdivision('Operações internas', page('solicitacoes'), page('approvals'), page('documentos', 'Central de documentos'),
      projectRecord('projetos.medicoes'), projectRecord('projetos.custos')),
  ] },
  { id: settingsGroupId, name: 'Configurações', icon: 'settings', subdivisions: [
    { operations: [
      { id: 'settings', slug: 'empresa', name: 'Empresa', icon: 'company' },
      { id: 'settings', slug: 'integracoes', name: 'Integrações', icon: 'plug' },
      { id: 'settings', slug: 'lgpd', name: 'LGPD', icon: 'lgpd' },
      page('users'),
      page('profiles'),
      page('audit'),
    ] },
  ] },
]

export function groupOperations(group: VisibleGroup) {
  return group.subdivisions.flatMap(subdivision => subdivision.operations)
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
