import type { icons } from '../ui/icons'
import { profileActions, scopableResource } from './authorization'
import type { Action } from './catalog'
import type { Grant, ScopeCondition } from './model'

export type IconKey = keyof typeof icons

export type PermissionSubmenu = {
  id: string
  resource: string
  title: string
  description: string
  actions: readonly Action[]
  scopable: boolean
  /** Recursos de menu pai adicionais necessários para que o submenu apareça na navegação. */
  requiredParents?: readonly string[]
}

export type PermissionMenu = {
  id: string
  /** Recurso principal habilitado quando o menu é marcado (ex.: página ou área). */
  resource: string
  title: string
  description: string
  icon: IconKey
  /** Ações editáveis diretamente no menu quando ele não delega tudo aos submenus. */
  actions: readonly Action[]
  scopable: boolean
  /** Se verdadeiro, o próprio recurso do menu é apenas porta de entrada (`read`), enquanto ações avançadas ficam nos submenus. */
  gateOnly?: boolean
  submenus: readonly PermissionSubmenu[]
}

export type PermissionGroup = {
  id: string
  title: string
  description: string
  menus: readonly PermissionMenu[]
}

export type ResourceRuleDraft = {
  actions: Action[]
  scope: ScopeCondition[]
  expiresOn: string
}

export type ProfileDraftState = {
  rules: Record<string, ResourceRuleDraft>
  preservedGrants: Grant[]
}

function submenu(
  resource: string,
  title: string,
  description: string,
  options?: { requiredParents?: readonly string[]; scopable?: boolean },
): PermissionSubmenu {
  return {
    id: resource,
    resource,
    title,
    description,
    actions: profileActions[resource] ?? ['read'],
    scopable: options?.scopable ?? scopableResource(resource),
    requiredParents: options?.requiredParents,
  }
}

export const permissionGroups: readonly PermissionGroup[] = [
  {
    id: 'workspace',
    title: 'Workspace e Colaboração',
    description: 'Telas centrais de acompanhamento diário, aprovações e autoatendimento.',
    menus: [
      {
        id: 'dashboard',
        resource: 'dashboard',
        title: 'Visão geral',
        description: 'Indicadores principais, resumo de pendências e atalhos iniciais.',
        icon: 'home',
        actions: profileActions.dashboard ?? ['read'],
        scopable: false,
        submenus: [],
      },
      {
        id: 'approvals',
        resource: 'approvals',
        title: 'Aprovações',
        description: 'Fila de análise e decisão sobre solicitações encaminhadas.',
        icon: 'approvals',
        actions: profileActions.approvals ?? ['read', 'approve'],
        scopable: scopableResource('approvals'),
        submenus: [],
      },
      {
        id: 'solicitacoes',
        resource: 'solicitacoes',
        title: 'Solicitações internas',
        description: 'Envio e acompanhamento das próprias solicitações.',
        icon: 'inbox',
        actions: profileActions.solicitacoes ?? ['read', 'create'],
        scopable: false,
        submenus: [],
      },
      {
        id: 'tarefas',
        resource: 'tarefas',
        title: 'Tarefas e calendário',
        description: 'Agenda de entregas e prazos disponíveis para a conta.',
        icon: 'calendar',
        actions: profileActions.tarefas ?? ['read'],
        scopable: false,
        submenus: [],
      },
      {
        id: 'portal',
        resource: 'portal',
        title: 'Portal do colaborador',
        description: 'Acesso a documentos publicados, comunicados e tarefas próprias.',
        icon: 'people',
        actions: profileActions.portal ?? ['read'],
        scopable: false,
        submenus: [],
      },
    ],
  },
  {
    id: 'operacao-projetos',
    title: 'Projetos e Dados',
    description: 'Gestão de projetos, apontamentos, medições, custos e importações.',
    menus: [
      {
        id: 'projetos',
        resource: 'projetos',
        title: 'Projetos e Operações',
        description: 'Carteira de projetos, plano de entregas e submenus operacionais.',
        icon: 'briefcase',
        actions: profileActions.projetos ?? ['read', 'create', 'update'],
        scopable: scopableResource('projetos'),
        submenus: [
          submenu('projetos.tarefas', 'Tarefas do projeto', 'Criação, atribuição e andamento de tarefas por projeto.'),
          submenu('projetos.horas', 'Apontamentos de horas', 'Registro e aprovação de horas trabalhadas nos projetos.'),
          submenu('projetos.medicoes', 'Medições', 'Registro e aprovação de medições de entrega.'),
          submenu('projetos.custos', 'Custos do projeto', 'Lançamentos de custos vinculados ao projeto.'),
          submenu('projetos.custo-hora', 'Custo-hora das pessoas', 'Consulta e definição de taxas horárias para margem.', { scopable: false }),
        ],
      },
      {
        id: 'importacoes',
        resource: 'importacoes',
        title: 'Importações e Integrações',
        description: 'Mapeamento de planilhas, validação de lotes e execução.',
        icon: 'upload',
        actions: profileActions.importacoes ?? ['read', 'create', 'execute'],
        scopable: false,
        submenus: [],
      },
    ],
  },
  {
    id: 'setores-negocio',
    title: 'Setores de Negócio',
    description: 'Módulos especializados de Financeiro, Comercial, RH, Contratos e Compras.',
    menus: [
      {
        id: 'financeiro',
        resource: 'financeiro',
        title: 'Financeiro',
        description: 'Contas a pagar e receber, contas bancárias, faturamento e metas.',
        icon: 'wallet',
        actions: ['read'],
        scopable: false,
        gateOnly: true,
        submenus: [
          submenu('financeiro.lancamentos', 'Todos os lançamentos e títulos', 'Contas a pagar/receber, aprovações e baixa financeira.'),
          submenu('projetos.faturamento', 'Previsões de faturamento', 'Previsões e registros de faturamento vinculados a projetos.', {
            requiredParents: ['projetos'],
          }),
        ],
      },
      {
        id: 'comercial',
        resource: 'comercial',
        title: 'Comercial e CRM',
        description: 'Carteira de clientes, contatos, oportunidades e propostas.',
        icon: 'handshake',
        actions: ['read'],
        scopable: false,
        gateOnly: true,
        submenus: [
          submenu('comercial.crm', 'Clientes e oportunidades', 'Cadastro de clientes e movimentação do funil de vendas.'),
        ],
      },
      {
        id: 'rh-dp',
        resource: 'rh-dp',
        title: 'Recursos Humanos e DP',
        description: 'Gestão de colaboradores, férias, remuneração, folha e comunicados.',
        icon: 'people',
        actions: ['read'],
        scopable: false,
        gateOnly: true,
        submenus: [
          submenu('rh-dp.colaboradores', 'Cadastro funcional e admissões', 'Admissão, alteração de vínculo e desligamento.'),
          submenu('rh-dp.ferias', 'Férias', 'Consulta e aprovação de períodos de férias.'),
          submenu('rh-dp.remuneracao', 'Remuneração (dado sensível)', 'Visualização e alteração de salários e valores mensais.'),
          submenu('rh-dp.folha', 'Folha de pagamento', 'Consulta, aprovação e exportação da folha.'),
        ],
      },
      {
        id: 'contratos',
        resource: 'contratos',
        title: 'Jurídico e Contratos',
        description: 'Redação, emissão, assinatura de contratos e gestão de modelos.',
        icon: 'scale',
        actions: ['read'],
        scopable: false,
        gateOnly: true,
        submenus: [
          submenu('contratos.documentos', 'Emissão e assinatura', 'Redigir, emitir, assinar e cancelar contratos e aditivos.'),
          submenu('contratos.modelos', 'Modelos de contrato', 'Consulta e edição de templates contratuais.', { scopable: false }),
        ],
      },
      {
        id: 'compras',
        resource: 'compras',
        title: 'Compras e Fornecedores',
        description: 'Solicitações de compra, cotações, aprovação e pedidos.',
        icon: 'cart',
        actions: ['read'],
        scopable: false,
        gateOnly: true,
        submenus: [
          submenu('compras.pedidos', 'Solicitações, cotações e pedidos', 'Abertura de demandas, cotações e aprovação de compras.'),
        ],
      },
      {
        id: 'relatorios',
        resource: 'relatorios',
        title: 'Relatórios e metas',
        description: 'Consultas gerenciais, exportação e acompanhamento de metas.',
        icon: 'chart',
        actions: profileActions.relatorios ?? ['read', 'export'],
        scopable: false,
        submenus: [
          submenu('relatorios.metas', 'Metas e indicadores', 'Cadastro e edição de metas operacionais.'),
        ],
      },
      {
        id: 'documentos',
        resource: 'documentos',
        title: 'Central de documentos',
        description: 'Publicação e consulta de guias, modelos e políticas internas.',
        icon: 'folder',
        actions: profileActions.documentos ?? ['read', 'create', 'update'],
        scopable: scopableResource('documentos'),
        submenus: [],
      },
      {
        id: 'conhecimento',
        resource: 'conhecimento',
        title: 'Comunicados internos',
        description: 'Redação e publicação de avisos e comunicados da empresa.',
        icon: 'book',
        actions: profileActions.conhecimento ?? ['read', 'create', 'update'],
        scopable: scopableResource('conhecimento'),
        submenus: [],
      },
    ],
  },
  {
    id: 'administracao',
    title: 'Administração e Governança',
    description: 'Configurações do workspace, controle de acessos, unidades e auditoria.',
    menus: [
      {
        id: 'users',
        resource: 'users',
        title: 'Usuários',
        description: 'Cadastro de contas, vínculo organizacional, perfis e ativação.',
        icon: 'people',
        actions: profileActions.users ?? ['read', 'create', 'update', 'deactivate'],
        scopable: false,
        submenus: [],
      },
      {
        id: 'profiles',
        resource: 'profiles',
        title: 'Perfis e permissões',
        description: 'Criação, edição, duplicação e status dos perfis de acesso.',
        icon: 'shield',
        actions: profileActions.profiles ?? ['read', 'create', 'update', 'deactivate'],
        scopable: false,
        submenus: [],
      },
      {
        id: 'organization',
        resource: 'organization',
        title: 'Estrutura organizacional',
        description: 'Empresas, filiais, departamentos, centros de custo e equipes.',
        icon: 'org',
        actions: profileActions.organization ?? ['read', 'create', 'update', 'deactivate'],
        scopable: false,
        submenus: [],
      },
      {
        id: 'audit',
        resource: 'audit',
        title: 'Auditoria',
        description: 'Histórico completo de eventos e alterações do workspace.',
        icon: 'audit',
        actions: profileActions.audit ?? ['read'],
        scopable: false,
        submenus: [],
      },
      {
        id: 'settings',
        resource: 'settings',
        title: 'Configurações do workspace',
        description: 'Preferências gerais, empresa, integrações, LGPD e disponibilidade das operações.',
        icon: 'settings',
        actions: profileActions.settings ?? ['read', 'update'],
        scopable: false,
        submenus: [],
      },
    ],
  },
]

export const allMenus: readonly PermissionMenu[] = permissionGroups.flatMap(group => group.menus)

const menuByResource = new Map<string, PermissionMenu>()
const submenuByResource = new Map<string, { menu: PermissionMenu; submenu: PermissionSubmenu }>()

for (const menu of allMenus) {
  menuByResource.set(menu.resource, menu)
  for (const item of menu.submenus) {
    submenuByResource.set(item.resource, { menu, submenu: item })
  }
}

export function findMenuByResource(resource: string) {
  return menuByResource.get(resource)
}

export function isKnownMenuResource(resource: string) {
  return menuByResource.has(resource) || submenuByResource.has(resource)
}

export function isResourceActive(rules: Record<string, ResourceRuleDraft>, resource: string) {
  return (rules[resource]?.actions.length ?? 0) > 0
}

export type MenuSelectionStatus = 'checked' | 'partial' | 'unchecked'

export function menuSelectionStatus(menu: PermissionMenu, rules: Record<string, ResourceRuleDraft>): MenuSelectionStatus {
  const menuActive = isResourceActive(rules, menu.resource)
  if (!menu.submenus.length) return menuActive ? 'checked' : 'unchecked'
  const activeSubmenus = menu.submenus.filter(item => isResourceActive(rules, item.resource)).length
  if (activeSubmenus === 0) return menuActive && !menu.gateOnly ? 'partial' : menuActive ? 'checked' : 'unchecked'
  if (activeSubmenus === menu.submenus.length && (menuActive || menu.gateOnly)) return 'checked'
  return 'partial'
}

export function groupCounts(group: PermissionGroup, rules: Record<string, ResourceRuleDraft>) {
  const total = group.menus.length
  const active = group.menus.filter(menu => menuSelectionStatus(menu, rules) !== 'unchecked').length
  return { active, total }
}

export function countPermissionStats(rules: Record<string, ResourceRuleDraft>) {
  const totalMenus = allMenus.length
  const activeMenus = allMenus.filter(menu => menuSelectionStatus(menu, rules) !== 'unchecked').length
  const totalSubmenus = allMenus.reduce((sum, menu) => sum + menu.submenus.length, 0)
  const activeSubmenus = allMenus.reduce(
    (sum, menu) => sum + menu.submenus.filter(item => isResourceActive(rules, item.resource)).length,
    0,
  )
  const scopedCount = Object.values(rules).filter(rule => rule.actions.length > 0 && rule.scope.length > 0).length
  const expiringCount = Object.values(rules).filter(rule => rule.actions.length > 0 && Boolean(rule.expiresOn)).length
  return { totalMenus, activeMenus, totalSubmenus, activeSubmenus, scopedCount, expiringCount }
}

function emptyRule(): ResourceRuleDraft {
  return { actions: [], scope: [], expiresOn: '' }
}

function ensureRead(actions: Action[], available: readonly Action[]): Action[] {
  if (actions.includes('read') || !available.includes('read')) return actions
  return ['read', ...actions]
}

function activateMenuGate(
  next: Record<string, ResourceRuleDraft>,
  resource: string,
  requiredParents?: readonly string[],
) {
  const parentResources = [resource, ...(requiredParents ?? [])]
  for (const parentId of parentResources) {
    const parentMenu = menuByResource.get(parentId)
    const available = parentMenu?.actions ?? profileActions[parentId] ?? ['read']
    const existing = next[parentId] ?? emptyRule()
    if (!existing.actions.includes('read') && available.includes('read')) {
      next[parentId] = { ...existing, actions: ['read', ...existing.actions] }
    }
  }
}

export function toggleMenuSelection(
  menu: PermissionMenu,
  checked: boolean,
  rules: Record<string, ResourceRuleDraft>,
): Record<string, ResourceRuleDraft> {
  const next = { ...rules }
  if (checked) {
    next[menu.resource] = {
      ...(next[menu.resource] ?? emptyRule()),
      actions: ensureRead(next[menu.resource]?.actions.length ? next[menu.resource].actions : ['read'], menu.actions),
    }
    for (const item of menu.submenus) {
      const existing = next[item.resource]
      if (!existing?.actions.length) {
        next[item.resource] = { ...(existing ?? emptyRule()), actions: ['read'] }
      }
      if (item.requiredParents?.length) {
        activateMenuGate(next, menu.resource, item.requiredParents)
      }
    }
  } else {
    delete next[menu.resource]
    for (const item of menu.submenus) {
      delete next[item.resource]
    }
  }
  return next
}

export function toggleSubmenuSelection(
  menu: PermissionMenu,
  item: PermissionSubmenu,
  checked: boolean,
  rules: Record<string, ResourceRuleDraft>,
): Record<string, ResourceRuleDraft> {
  const next = { ...rules }
  if (checked) {
    const existing = next[item.resource] ?? emptyRule()
    next[item.resource] = {
      ...existing,
      actions: ensureRead(existing.actions.length ? existing.actions : ['read'], item.actions),
    }
    activateMenuGate(next, menu.resource, item.requiredParents)
  } else {
    delete next[item.resource]
    if (menu.gateOnly && !menu.submenus.some(sub => sub.resource !== item.resource && isResourceActive(next, sub.resource))) {
      delete next[menu.resource]
    }
  }
  return next
}

export function toggleGroupSelection(
  group: PermissionGroup,
  checked: boolean,
  rules: Record<string, ResourceRuleDraft>,
): Record<string, ResourceRuleDraft> {
  let next = { ...rules }
  for (const menu of group.menus) {
    next = toggleMenuSelection(menu, checked, next)
  }
  return next
}

export function toggleAllSelection(checked: boolean): Record<string, ResourceRuleDraft> {
  if (!checked) return {}
  let next: Record<string, ResourceRuleDraft> = {}
  for (const group of permissionGroups) {
    next = toggleGroupSelection(group, true, next)
  }
  return next
}

export function setResourceAction(
  menu: PermissionMenu,
  resource: string,
  action: Action,
  checked: boolean,
  rules: Record<string, ResourceRuleDraft>,
  submenuItem?: PermissionSubmenu,
): Record<string, ResourceRuleDraft> {
  const available = submenuItem?.actions ?? menu.actions
  const next = { ...rules }
  const current = next[resource] ?? emptyRule()
  let nextActions = checked
    ? available.filter(item => item === action || current.actions.includes(item))
    : current.actions.filter(item => item !== action)

  if (checked && action !== 'read' && available.includes('read')) {
    nextActions = ensureRead(nextActions, available)
  }
  if (!checked && action === 'read') {
    nextActions = []
  }

  if (nextActions.length === 0) {
    delete next[resource]
    if (submenuItem && menu.gateOnly && !menu.submenus.some(sub => isResourceActive(next, sub.resource))) {
      delete next[menu.resource]
    }
    if (!submenuItem && !menu.gateOnly) {
      for (const sub of menu.submenus) delete next[sub.resource]
    }
  } else {
    next[resource] = { ...current, actions: nextActions }
    if (submenuItem) {
      activateMenuGate(next, menu.resource, submenuItem.requiredParents)
    }
  }
  return next
}

export function setResourceScope(
  resource: string,
  scope: ScopeCondition[],
  rules: Record<string, ResourceRuleDraft>,
): Record<string, ResourceRuleDraft> {
  const current = rules[resource]
  if (!current) return rules
  return { ...rules, [resource]: { ...current, scope } }
}

export function setResourceExpiry(
  resource: string,
  expiresOn: string,
  rules: Record<string, ResourceRuleDraft>,
): Record<string, ResourceRuleDraft> {
  const current = rules[resource]
  if (!current) return rules
  return { ...rules, [resource]: { ...current, expiresOn } }
}

export function grantsToProfileDraft(grants: readonly Grant[]): ProfileDraftState {
  const rules: Record<string, ResourceRuleDraft> = {}
  const preservedGrants: Grant[] = []

  for (const grant of grants) {
    if (!isKnownMenuResource(grant.resource) || rules[grant.resource]) {
      preservedGrants.push(grant)
      continue
    }
    const allowed = profileActions[grant.resource]
    if (!allowed) {
      preservedGrants.push(grant)
      continue
    }
    const actions = grant.actions.filter(action => allowed.includes(action))
    if (!actions.length) continue
    rules[grant.resource] = {
      actions,
      scope: scopableResource(grant.resource) ? grant.scope : [],
      expiresOn: grant.expiresOn ?? '',
    }
  }

  return { rules, preservedGrants }
}

export function profileDraftToGrants(draft: ProfileDraftState): Grant[] {
  const orderedResources: string[] = []
  for (const menu of allMenus) {
    orderedResources.push(menu.resource)
    for (const sub of menu.submenus) orderedResources.push(sub.resource)
  }

  const grants: Grant[] = []
  const emitted = new Set<string>()

  for (const resource of orderedResources) {
    if (emitted.has(resource)) continue
    const rule = draft.rules[resource]
    if (!rule || rule.actions.length === 0) continue
    emitted.add(resource)
    grants.push({
      resource,
      actions: [...rule.actions],
      scope: scopableResource(resource) ? [...rule.scope] : [],
      expiresOn: rule.expiresOn,
    })
  }

  return [...grants, ...draft.preservedGrants]
}
