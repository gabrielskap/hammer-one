import { bookDefinition, type BookId } from '../domain/books'
import { areas, isDemoArea } from '../domain/catalog'
import type { DemoState } from '../domain/model'
import { canReadProjectBook } from '../domain/work-records'
import type { WorkspaceContext } from './context'
import type { NavItem } from './navigation'

type Operation = { id: string; name?: string; slug?: string; kind?: string; projectBook?: BookId; scope?: string }
type Subdivision = { name?: string; operations: Operation[] }
type Group = { id: string; name: string; icon: NavItem['icon']; subdivisions: Subdivision[] }
export type SectorOperation = NavItem & Operation & { planned: boolean }
export type VisibleGroup = Omit<Group, 'subdivisions'> & { subdivisions: { name?: string; operations: SectorOperation[] }[] }

const page = (id: string, name?: string): Operation => ({ id, name })
const topic = (id: string, slug: string, name: string, scope: string): Operation => ({ id, slug, name, scope })
const record = (id: string, slug: string, name: string, kind: string): Operation => ({ id, slug, name, kind })
const projectRecord = (book: BookId, name = bookDefinition(book).title): Operation => ({
  id: 'projetos', slug: book.slice('projetos.'.length), name, projectBook: book,
})
const subdivision = (name: string, ...operations: Operation[]): Subdivision => ({ name, operations })
const planning = (...operations: Operation[]): Subdivision => ({ operations })

export const settingsGroupId = 'configuracoes'

const groupOrder: Group[] = [
  { id: 'produto-tecnologia', name: 'Produto e Tecnologia', icon: 'code', subdivisions: [
    subdivision('Engenharia/Dev', page('projetos', 'Lista de projetos'), page('tarefas'), projectRecord('projetos.horas')),
    planning(
      topic('projetos', 'produto', 'Produto (PM/PO)', 'Organizar o backlog, priorizar entregas e acompanhar a evolução do produto.'),
      topic('projetos', 'design', 'Design (UX/UI)', 'Organizar pesquisas, protótipos e validações de interface.'),
      topic('projetos', 'qa', 'QA', 'Planejar os testes, registrar defeitos e acompanhar as validações de cada versão.'),
    ),
    subdivision('Dados', page('importacoes'), topic('importacoes', 'analise-de-dados', 'Análise de dados', 'Definir indicadores, fontes e rotinas de análise.')),
    planning(topic('ti', 'infra-devops', 'Infra/DevOps', 'Organizar a arquitetura técnica, a gestão de servidores, as rotinas de entrega e os controles de segurança da informação.')),
  ] },
  { id: 'comercial', name: 'Comercial (Vendas)', icon: 'handshake', subdivisions: [
    subdivision('Pré-vendas (SDR/BDR)', record('comercial', 'contatos', 'Contatos', 'Contato'),
      record('comercial', 'oportunidades', 'Oportunidades', 'Oportunidade')),
    subdivision('Closers', record('comercial', 'propostas', 'Propostas', 'Proposta'),
      topic('comercial', 'negociacao', 'Demonstrações e negociação', 'Acompanhar demonstrações técnicas, negociações e fechamento de contratos.')),
    planning(topic('comercial', 'parcerias', 'Parcerias', 'Cadastrar parceiros comerciais e acompanhar as oportunidades em conjunto.')),
  ] },
  { id: 'marketing', name: 'Marketing', icon: 'megaphone', subdivisions: [planning(
    topic('marketing', 'growth', 'Growth', 'Planejar geração de demanda, experimentos e eventos.'),
    topic('marketing', 'conteudo', 'Conteúdo', 'Organizar pautas, publicações e iniciativas de SEO.'),
    topic('marketing', 'performance', 'Performance (Tráfego)', 'Acompanhar campanhas pagas, investimento e resultados.'),
    topic('marketing', 'branding', 'Branding', 'Organizar o posicionamento da marca e os materiais institucionais.'),
  )] },
  { id: 'sucesso-atendimento', name: 'Sucesso e Atendimento', icon: 'headphones', subdivisions: [planning(
    topic('sucesso', 'suporte', 'Suporte Técnico (N1, N2, N3)', 'Receber, classificar e encaminhar chamados conforme o nível de suporte.'),
    topic('sucesso', 'onboarding', 'Onboarding', 'Acompanhar a implantação, os marcos de ativação e o treinamento dos clientes.'),
    topic('sucesso', 'customer-success', 'Customer Success (CS)', 'Acompanhar a saúde da carteira, a retenção e as oportunidades de expansão.'),
  )] },
  { id: 'financeiro', name: 'Financeiro', icon: 'wallet', subdivisions: [
    subdivision('Contas a pagar e receber', page('financeiro', 'Todos os lançamentos'),
      record('financeiro', 'contas-a-pagar', 'Contas a pagar', 'Conta a pagar'),
      record('financeiro', 'contas-a-receber', 'Contas a receber', 'Conta a receber')),
    subdivision('Tesouraria', topic('financeiro', 'fluxo-de-caixa', 'Fluxo de caixa', 'Acompanhar entradas, saídas, saldos e cobranças da tesouraria.')),
    subdivision('Faturamento', projectRecord('projetos.faturamento', 'Previsões de faturamento'),
      topic('financeiro', 'emissao-fiscal', 'Emissão de notas fiscais', 'Definir os documentos, as etapas e as integrações necessárias à emissão fiscal.')),
    subdivision('Controladoria (FP&A)', page('relatorios'),
      topic('financeiro', 'orcamento', 'Orçamento e margem', 'Acompanhar o orçamento anual, a margem por projeto e os indicadores de lucratividade.')),
  ] },
  { id: 'recursos-humanos-dp', name: 'Recursos Humanos e DP', icon: 'people', subdivisions: [
    subdivision('Departamento Pessoal (DP)', record('rh-dp', 'colaboradores', 'Colaboradores', 'Colaborador'),
      record('rh-dp', 'admissoes', 'Admissões', 'Admissão'), record('rh-dp', 'ferias', 'Férias', 'Férias'),
      record('rh-dp', 'beneficios', 'Benefícios', 'Benefício'),
      topic('rh-dp', 'folha-ponto', 'Folha e ponto', 'Definir o registro de jornada, as conferências e o processamento da folha.')),
    planning(topic('rh-dp', 'recrutamento', 'Recrutamento', 'Organizar vagas, etapas de seleção e contratação.')),
    subdivision('Cultura e DHO', page('portal'), page('conhecimento', 'Comunicados internos'),
      topic('rh-dp', 'desempenho-clima', 'Desempenho e clima', 'Definir ciclos de avaliação, pesquisa de clima e desenvolvimento de pessoas.')),
  ] },
  { id: 'juridico-compliance', name: 'Jurídico e Compliance', icon: 'scale', subdivisions: [
    subdivision('Contratos', record('contratos', 'servicos', 'Prestação de serviços', 'Prestação de serviço'),
      record('contratos', 'fornecimento', 'Fornecimento', 'Fornecimento'), record('contratos', 'aditivos', 'Aditivos', 'Aditivo'),
      topic('juridico', 'termos-de-uso', 'Termos de uso', 'Organizar a revisão e a publicação de termos e documentos contratuais.')),
    planning(topic('juridico', 'propriedade-intelectual', 'Propriedade Intelectual', 'Acompanhar a documentação e o registro de software.'),
      topic('compliance', 'privacidade', 'Privacidade (LGPD)', 'Organizar o inventário de dados pessoais, os responsáveis e os procedimentos de privacidade.')),
  ] },
  { id: 'administrativo-operacoes', name: 'Administrativo e Operações', icon: 'briefcase', subdivisions: [
    subdivision('Facilities', page('logistica', 'Logística interna'),
      topic('patrimonio', 'equipamentos', 'Equipamentos e patrimônio', 'Organizar equipamentos, responsáveis, movimentações e contratos de escritório.')),
    subdivision('Compras (Procurement)', record('compras', 'solicitacoes', 'Solicitações de compra', 'Solicitação de compra'),
      record('compras', 'cotacoes', 'Cotações', 'Cotação'), record('compras', 'fornecedores', 'Fornecedores', 'Fornecedor')),
    subdivision('TI Interna', topic('ti', 'licencas', 'Licenças e suporte interno', 'Organizar licenças de software, equipamentos de trabalho e chamados internos.')),
    subdivision('Operações internas', page('solicitacoes'), page('approvals'), page('documentos', 'Central de documentos'),
      projectRecord('projetos.medicoes'), projectRecord('projetos.custos')),
  ] },
  { id: settingsGroupId, name: 'Configurações', icon: 'settings', subdivisions: [
    subdivision('Workspace', page('settings', 'Preferências gerais'), { id: 'settings', slug: 'disponibilidade', name: 'Disponibilidade das operações' }),
    subdivision('Acessos e governança', page('users'), page('profiles'), page('organization'), page('audit')),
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
  const additional = areas.filter(area => !seen.has(area.id))
  return additional.length ? [...groups, { name: 'Outras áreas', areas: additional }] : groups
}

/** `hidePlanned` retira os tópicos ainda sem funcionalidade (telas "Planejado"), usado no produto conectado. */
export function visibleGroups(links: NavItem[], state: DemoState, can: WorkspaceContext['can'], hidePlanned = false): VisibleGroup[] {
  const allowed = new Map(links.map(link => [link.id, link]))
  const projects = state.org.filter(unit => unit.type === 'project')
  return groupOrder.flatMap(group => {
    const subdivisions = group.subdivisions.flatMap(subdivision => {
      const operations = subdivision.operations.flatMap(operation => {
        const link = allowed.get(operation.id)
        if (!link) return []
        const book = operation.projectBook
        if (book && !can(book, 'read') && !projects.some(project => canReadProjectBook(state, can, project.id, book))) return []
        const area = areas.find(item => item.id === operation.id)
        const path = operation.scope ? `/planejamento/${group.id}/${operation.slug}` :
          operation.slug ? `${link.path}?${new URLSearchParams({ operacao: operation.slug })}` : link.path
        return [{ ...link, ...operation, name: operation.name ?? link.name, path,
          icon: operation.scope ? group.icon : link.icon, planned: Boolean(operation.scope || (area && !isDemoArea(area.id))) }]
          .filter(item => !hidePlanned || !item.planned)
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
    return base === pathname ? [{ group, operation, slug: new URLSearchParams(query).get('operacao') }] : []
  }))
  return matches.find(item => item.slug === slug) ?? (matches[0] && { group: matches[0].group, operation: undefined })
}
