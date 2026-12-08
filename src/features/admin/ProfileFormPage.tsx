import { useId, useMemo, useState } from 'react'
import {
  ChevronDown, ChevronUp, FlaskConical, Lock, Plus, Save, Search, ShieldCheck, SlidersHorizontal, Trash2,
} from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, useWorkspaceMutation } from '../../api/client'
import { useApp, type WorkspaceContext } from '../../app/context'
import { visibleLinks } from '../../app/navigation'
import { rhDpGroupId, visibleGroups } from '../../app/sectors'
import { userAccess } from '../../domain/access'
import { adminProfileId } from '../../domain/authorization'
import { actions, areas, type Action, type AreaId } from '../../domain/catalog'
import { dimensions, profileInputSchema, scopeLabels } from '../../domain/model'
import type { Dimension, Profile, ProfileInput, ScopeCondition, User, WorkspaceState } from '../../domain/model'
import {
  allMenus,
  countPermissionStats,
  findMenuByResource,
  grantsToProfileDraft,
  groupCounts,
  isResourceActive,
  menuSelectionStatus,
  permissionGroups,
  profileDraftToGrants,
  setResourceAction,
  setResourceExpiry,
  setResourceScope,
  toggleAllSelection,
  toggleGroupSelection,
  toggleMenuSelection,
  toggleSubmenuSelection,
  type PermissionMenu,
  type PermissionSubmenu,
  type ProfileDraftState,
  type ResourceRuleDraft,
} from '../../domain/profile-menu'
import {
  Badge, Button, Empty, ErrorText, Field, IconButton, LinkButton, Modal, normalize, PageHeading,
} from '../../ui/components'
import { icons } from '../../ui/icons'
import { Preview } from './ProfilePreview'
import './profiles.css'

const areaSet = new Set<string>(areas.map(area => area.id))
const workspaceShortcutIds = ['dashboard', 'approvals', 'solicitacoes', 'portal', 'tarefas']

function uniqueCopyName(baseName: string, profiles: readonly Profile[]) {
  const base = baseName.slice(0, 60)
  const names = new Set(profiles.map(item => item.name.toLocaleLowerCase('pt-BR')))
  let candidate = `${base} (cópia)`
  let counter = 2
  while (names.has(candidate.toLocaleLowerCase('pt-BR'))) {
    candidate = `${base} (cópia ${counter++})`
  }
  return candidate
}

function ScopeAndExpiryDrawer({
  resource,
  rule,
  scopable,
  error,
  onScopeChange,
  onExpiryChange,
}: {
  resource: string
  rule: ResourceRuleDraft
  scopable: boolean
  error?: string
  onScopeChange: (scope: ScopeCondition[]) => void
  onExpiryChange: (expiresOn: string) => void
}) {
  const { state } = useApp()
  const nextDimension = dimensions.find(dimension => !rule.scope.some(item => item.dimension === dimension))

  function updateCondition(index: number, condition: ScopeCondition) {
    onScopeChange(rule.scope.map((item, position) => (position === index ? condition : item)))
  }

  return (
    <div className="profile-scope-drawer">
      <div className="profile-scope-drawer-head">
        <p>
          {scopable
            ? rule.scope.length
              ? 'Todos os atributos abaixo devem corresponder ao registro.'
              : 'Escopo global ativo. Adicione atributos apenas se desejar restringir por unidade ou responsável.'
            : 'Este recurso segue escopo global. Defina uma data limite somente se a permissão for temporária.'}
        </p>
        {scopable && (
          <Button
            variant="outline"
            disabled={!nextDimension}
            onClick={() => {
              if (nextDimension) {
                onScopeChange([...rule.scope, { dimension: nextDimension, mode: 'subject' }])
              }
            }}
          >
            <Plus size={14} /> Adicionar atributo
          </Button>
        )}
      </div>

      {scopable && rule.scope.map((condition, index) => {
        const options = condition.dimension === 'owner'
          ? state.users
          : state.org.filter(unit => condition.dimension === 'unit' || unit.type === condition.dimension)
        return (
          <div className="scope-row" key={`${resource}-${condition.dimension}-${index}`}>
            <Field label="Atributo">
              <select
                value={condition.dimension}
                onChange={event => updateCondition(index, { dimension: event.target.value as Dimension, mode: 'subject' })}
              >
                {dimensions
                  .filter(dimension => dimension === condition.dimension || !rule.scope.some(item => item.dimension === dimension))
                  .map(dimension => (
                    <option key={dimension} value={dimension}>{scopeLabels[dimension]}</option>
                  ))}
              </select>
            </Field>
            <Field label="Correspondência">
              <select
                value={condition.mode}
                onChange={event => updateCondition(
                  index,
                  event.target.value === 'subject'
                    ? { dimension: condition.dimension, mode: 'subject' }
                    : { dimension: condition.dimension, mode: 'value', value: '' },
                )}
              >
                <option value="subject">Igual ao atributo do usuário</option>
                <option value="value">Valor selecionado</option>
              </select>
            </Field>
            {condition.mode === 'value' && (
              <Field label="Valor">
                <select
                  value={condition.value}
                  onChange={event => updateCondition(index, { ...condition, value: event.target.value })}
                >
                  <option value="">Selecione</option>
                  {options.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name}{item.active ? '' : ' (inativo)'}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <IconButton
              label={`Remover atributo ${scopeLabels[condition.dimension]}`}
              onClick={() => onScopeChange(rule.scope.filter((_, position) => position !== index))}
            >
              <Trash2 size={16} />
            </IconButton>
          </div>
        )
      })}

      <div className="profile-expiry-field">
        <Field label="Expira em (opcional)">
          <input type="date" value={rule.expiresOn} onChange={event => onExpiryChange(event.target.value)} />
        </Field>
      </div>
      {error && <ErrorText error={error} />}
    </div>
  )
}

function ActionCheckboxList({
  available,
  selected,
  onToggle,
}: {
  available: readonly Action[]
  selected: readonly Action[]
  onToggle: (action: Action, checked: boolean) => void
}) {
  return (
    <div className="profile-actions-checks">
      {available.map(action => {
        const checked = selected.includes(action)
        return (
          <label
            key={action}
            className={`profile-action-check${checked ? ' profile-action-check--checked' : ''}`}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={event => onToggle(action, event.target.checked)}
            />
            <span>{actions[action]}</span>
          </label>
        )
      })}
    </div>
  )
}

function SubmenuRow({
  submenu,
  rule,
  scopeOpen,
  error,
  onToggleSubmenu,
  onToggleAction,
  onToggleScope,
  onScopeChange,
  onExpiryChange,
}: {
  submenu: PermissionSubmenu
  rule?: ResourceRuleDraft
  scopeOpen: boolean
  error?: string
  onToggleSubmenu: (checked: boolean) => void
  onToggleAction: (action: Action, checked: boolean) => void
  onToggleScope: () => void
  onScopeChange: (scope: ScopeCondition[]) => void
  onExpiryChange: (expiresOn: string) => void
}) {
  const active = Boolean(rule && rule.actions.length > 0)
  const scopeLabel = !rule
    ? ''
    : rule.scope.length
      ? `${rule.scope.length} atributo(s)`
      : submenu.scopable
        ? 'Escopo global'
        : 'Vigência'

  return (
    <div className={`profile-submenu-item${active ? ' profile-submenu-item--active' : ''}`}>
      <div className="profile-submenu-head">
        <label className="profile-submenu-label">
          <input
            type="checkbox"
            checked={active}
            onChange={event => onToggleSubmenu(event.target.checked)}
          />
          <span>
            <strong>{submenu.title}</strong>
            <small>{submenu.description}</small>
          </span>
        </label>
        {active && (
          <button type="button" className="profile-expand-btn" onClick={onToggleScope} aria-expanded={scopeOpen}>
            <SlidersHorizontal size={13} />
            <span>{scopeLabel}{rule?.expiresOn ? ' · Temporária' : ''}</span>
            {scopeOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        )}
      </div>

      {active && rule && (
        <div className="profile-actions-row">
          <ActionCheckboxList
            available={submenu.actions}
            selected={rule.actions}
            onToggle={onToggleAction}
          />
        </div>
      )}

      {active && rule && scopeOpen && (
        <ScopeAndExpiryDrawer
          resource={submenu.resource}
          rule={rule}
          scopable={submenu.scopable}
          error={error}
          onScopeChange={onScopeChange}
          onExpiryChange={onExpiryChange}
        />
      )}
    </div>
  )
}

function MenuCard({
  menu,
  rules,
  expanded,
  openScopes,
  errors,
  areaDisabled,
  onToggleExpand,
  onToggleMenu,
  onToggleSubmenu,
  onToggleAction,
  onToggleScope,
  onScopeChange,
  onExpiryChange,
}: {
  menu: PermissionMenu
  rules: Record<string, ResourceRuleDraft>
  expanded: boolean
  openScopes: Record<string, boolean>
  errors: Record<string, string>
  areaDisabled: boolean
  onToggleExpand: () => void
  onToggleMenu: (checked: boolean) => void
  onToggleSubmenu: (submenu: PermissionSubmenu, checked: boolean) => void
  onToggleAction: (resource: string, action: Action, checked: boolean, submenu?: PermissionSubmenu) => void
  onToggleScope: (resource: string) => void
  onScopeChange: (resource: string, scope: ScopeCondition[]) => void
  onExpiryChange: (resource: string, expiresOn: string) => void
}) {
  const Icon = icons[menu.icon]
  const status = menuSelectionStatus(menu, rules)
  const menuRule = rules[menu.resource]
  const hasDetails = menu.submenus.length > 0 || menu.actions.length > 1 || menu.scopable
  const activeSubmenus = menu.submenus.filter(item => isResourceActive(rules, item.resource)).length
  const anyError = Boolean(
    errors[menu.resource] || menu.submenus.some(item => errors[item.resource]),
  )
  const isExpanded = hasDetails && (expanded || anyError)
  const menuScopeOpen = Boolean(openScopes[menu.resource] || errors[menu.resource])

  const cardClass = [
    'profile-menu-card',
    status === 'checked' ? 'profile-menu-card--active' : '',
    status === 'partial' ? 'profile-menu-card--partial' : '',
    isExpanded ? 'profile-menu-card--expanded' : '',
  ].filter(Boolean).join(' ')

  return (
    <article className={cardClass}>
      <div className="profile-menu-header">
        <span className="tile-icon tile-mint" aria-hidden="true"><Icon size={18} /></span>
        <div className="profile-menu-info">
          <div className="profile-menu-title-row">
            <strong>{menu.title}</strong>
            {areaDisabled && <span className="profile-chip profile-chip--warn">Área desativada no workspace</span>}
          </div>
          <small>{menu.description}</small>
          <div className="profile-menu-meta">
            {menu.submenus.length > 0 ? (
              <span className={`profile-chip${activeSubmenus > 0 ? ' profile-chip--mint' : ''}`}>
                {activeSubmenus}/{menu.submenus.length} submenus
              </span>
            ) : (
              <span className={`profile-chip${menuRule?.actions.length ? ' profile-chip--mint' : ''}`}>
                {menuRule?.actions.length
                  ? `${menuRule.actions.length} ${menuRule.actions.length === 1 ? 'ação' : 'ações'}`
                  : 'Desativado'}
              </span>
            )}
            {menuRule && menuRule.actions.length > 0 && !menu.gateOnly && menuRule.scope.length > 0 && (
              <span className="profile-chip">{menuRule.scope.length} atributo(s)</span>
            )}
            {menuRule?.expiresOn && <span className="profile-chip">Temporária</span>}
          </div>
        </div>
        <div className="profile-menu-controls">
          {hasDetails && (
            <button
              type="button"
              className="profile-expand-btn"
              onClick={onToggleExpand}
              aria-expanded={isExpanded}
            >
              <span>{menu.submenus.length > 0 ? 'Submenus' : 'Ações'}</span>
              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
          <label className="profile-check-wrap" title={status === 'checked' ? `Desmarcar ${menu.title}` : `Marcar ${menu.title}`}>
            <input
              type="checkbox"
              aria-label={`Habilitar menu ${menu.title}`}
              aria-checked={status === 'partial' ? 'mixed' : status === 'checked'}
              checked={status === 'checked'}
              ref={node => {
                if (node) node.indeterminate = status === 'partial'
              }}
              onChange={event => onToggleMenu(event.target.checked)}
            />
          </label>
        </div>
      </div>

      {isExpanded && (
        <div className="profile-menu-body">
          {!menu.gateOnly && (
            <div className="profile-submenu-item profile-submenu-item--active">
              <div className="profile-submenu-head">
                <div>
                  <strong>{menu.submenus.length ? 'Acesso principal do menu' : 'Ações permitidas'}</strong>
                  <small>
                    {menuRule?.actions.length
                      ? 'Selecione exatamente quais ações este perfil pode executar nesta tela.'
                      : 'Marque ao menos uma ação abaixo ou use o checkbox do card acima.'}
                  </small>
                </div>
                {menuRule && menuRule.actions.length > 0 && (
                  <button
                    type="button"
                    className="profile-expand-btn"
                    onClick={() => onToggleScope(menu.resource)}
                    aria-expanded={menuScopeOpen}
                  >
                    <SlidersHorizontal size={13} />
                    <span>
                      {menuRule.scope.length
                        ? `${menuRule.scope.length} atributo(s)`
                        : menu.scopable
                          ? 'Escopo global'
                          : 'Vigência'}
                      {menuRule.expiresOn ? ' · Temporária' : ''}
                    </span>
                    {menuScopeOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                )}
              </div>
              <ActionCheckboxList
                available={menu.actions}
                selected={menuRule?.actions ?? []}
                onToggle={(action, checked) => onToggleAction(menu.resource, action, checked)}
              />
              {menuRule && menuRule.actions.length > 0 && menuScopeOpen && (
                <ScopeAndExpiryDrawer
                  resource={menu.resource}
                  rule={menuRule}
                  scopable={menu.scopable}
                  error={errors[menu.resource]}
                  onScopeChange={scope => onScopeChange(menu.resource, scope)}
                  onExpiryChange={expiresOn => onExpiryChange(menu.resource, expiresOn)}
                />
              )}
            </div>
          )}

          {menu.gateOnly && (
            <p className="profile-gate-hint">
              O menu principal libera a entrada no setor. Selecione abaixo os submenus e ações permitidas:
            </p>
          )}

          {menu.submenus.length > 0 && (
            <div className="profile-submenu-list">
              {menu.submenus.map(sub => {
                const subRule = rules[sub.resource]
                const subScopeOpen = Boolean(openScopes[sub.resource] || errors[sub.resource])
                return (
                  <SubmenuRow
                    key={sub.id}
                    submenu={sub}
                    rule={subRule}
                    scopeOpen={subScopeOpen}
                    error={errors[sub.resource]}
                    onToggleSubmenu={checked => onToggleSubmenu(sub, checked)}
                    onToggleAction={(action, checked) => onToggleAction(sub.resource, action, checked, sub)}
                    onToggleScope={() => onToggleScope(sub.resource)}
                    onScopeChange={scope => onScopeChange(sub.resource, scope)}
                    onExpiryChange={expiresOn => onExpiryChange(sub.resource, expiresOn)}
                  />
                )
              })}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

function ProfileNavPreview({
  draftProfile,
  stats,
  preservedCount,
  onSimulate,
}: {
  draftProfile: Profile
  stats: ReturnType<typeof countPermissionStats>
  preservedCount: number
  onSimulate: () => void
}) {
  const { state, user } = useApp()
  const previewState: WorkspaceState = { ...state, profiles: [draftProfile] }
  const previewUser: User = { ...user, active: true, profileIds: [draftProfile.id] }
  const previewLinks = visibleLinks(previewState, previewUser)
  const previewCan: WorkspaceContext['can'] = (resource, action, target = {}) =>
    userAccess(previewState, previewUser, { resource, action, target })
  const previewGroups = visibleGroups(previewLinks, previewState, previewCan)
  const workspaceLinks = previewLinks.filter(item => workspaceShortcutIds.includes(item.id))
  const sectorLinks = previewLinks.filter(item => item.path.startsWith('/setores/') && !workspaceShortcutIds.includes(item.id))
  const rhDpGroup = previewGroups.find(group => group.id === rhDpGroupId)
  const rhDpOperations = rhDpGroup?.subdivisions.flatMap(sub => sub.operations.filter(op => op.id === 'rh-dp')) ?? []
  const settingsGroup = previewGroups.find(group => group.id === 'configuracoes')

  return (
    <aside className="panel profile-sidebar-preview" aria-label="Prévia da navegação resultante">
      <div>
        <h3>Prévia do menu lateral</h3>
        <p>Visualização em tempo real do que um usuário com este perfil verá no sistema.</p>
      </div>

      <div className="profile-nav-preview">
        {!workspaceLinks.length && !sectorLinks.length && !settingsGroup && (
          <small>Nenhum menu visível ainda. Marque ao menos um item à esquerda.</small>
        )}
        {workspaceLinks.length > 0 && (
          <div className="profile-nav-preview-section">
            <h4>Workspace</h4>
            <ul>
              {workspaceLinks.map(item => {
                const Icon = icons[item.icon]
                return (
                  <li key={item.id} className="profile-nav-preview-item">
                    <Icon size={14} aria-hidden="true" />
                    <span>{item.name}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {sectorLinks.length > 0 && (
          <div className="profile-nav-preview-section">
            <h4>Setores</h4>
            <ul>
              {sectorLinks.map(item => {
                const Icon = icons[item.icon]
                return (
                  <li key={item.id}>
                    <div className="profile-nav-preview-item">
                      <Icon size={14} aria-hidden="true" />
                      <span>{item.name}</span>
                    </div>
                    {item.id === 'rh-dp' && rhDpOperations.length > 0 && (
                      <ul className="profile-nav-preview-sub">
                        {rhDpOperations.map(op => (
                          <li key={op.path}>{op.name}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {settingsGroup && (
          <div className="profile-nav-preview-section">
            <h4>Configurações</h4>
            <ul>
              <li className="profile-nav-preview-item">
                <icons.settings size={14} aria-hidden="true" />
                <span>{settingsGroup.name}</span>
              </li>
              <ul className="profile-nav-preview-sub">
                {settingsGroup.subdivisions.flatMap(sub => sub.operations).map(op => (
                  <li key={op.path}>{op.name}</li>
                ))}
              </ul>
            </ul>
          </div>
        )}
      </div>

      <div className="profile-preview-metrics">
        <div><span>Menus habilitados</span><strong>{stats.activeMenus} / {stats.totalMenus}</strong></div>
        <div><span>Submenus ativos</span><strong>{stats.activeSubmenus} / {stats.totalSubmenus}</strong></div>
        <div><span>Regras geradas</span><strong>{draftProfile.grants.length}</strong></div>
        <div><span>Com escopo ABAC</span><strong>{stats.scopedCount}</strong></div>
        {stats.expiringCount > 0 && <div><span>Com data limite</span><strong>{stats.expiringCount}</strong></div>}
        {preservedCount > 0 && <div><span>Regras preservadas</span><strong>{preservedCount}</strong></div>}
      </div>

      <Button variant="outline" onClick={onSimulate}>
        <FlaskConical size={16} /> Simular acesso com usuário
      </Button>
    </aside>
  )
}

export function ProfileFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const copyId = params.get('copiar') ?? undefined
  const { state } = useApp()

  if (id === adminProfileId) {
    return (
      <Empty
        title="Perfil protegido"
        description="O perfil de administração padrão não pode ser editado. Crie ou duplique outro perfil para personalizar acessos."
        action={<LinkButton to="/perfis" back>Voltar para perfis</LinkButton>}
      />
    )
  }

  const editTarget = id ? state.profiles.find(item => item.id === id) : undefined
  if (id && !editTarget) {
    return (
      <Empty
        title="Perfil não encontrado"
        description="Confira o endereço ou retorne para a listagem de perfis e permissões."
        action={<LinkButton to="/perfis" back>Voltar para perfis</LinkButton>}
      />
    )
  }

  const copySource = !id && copyId ? state.profiles.find(item => item.id === copyId) : undefined
  const duplicateName = copySource ? uniqueCopyName(copySource.name, state.profiles) : undefined

  return (
    <ProfileFormEditor
      key={`${id ?? 'new'}:${copySource?.id ?? ''}`}
      profileId={editTarget?.id}
      source={editTarget ?? copySource}
      duplicateName={duplicateName}
    />
  )
}

function ProfileFormEditor({
  profileId,
  source,
  duplicateName,
}: {
  profileId?: string
  source?: Profile
  duplicateName?: string
}) {
  const navigate = useNavigate()
  const { state } = useApp()
  const formId = useId()
  const [name, setName] = useState(duplicateName ?? source?.name ?? '')
  const [description, setDescription] = useState(source?.description ?? '')
  const [draft, setDraft] = useState<ProfileDraftState>(() => grantsToProfileDraft(source?.grants ?? []))
  const [search, setSearch] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    const initialDraft = grantsToProfileDraft(source?.grants ?? [])
    for (const menu of allMenus) {
      if (menu.submenus.some(sub => isResourceActive(initialDraft.rules, sub.resource))) {
        initial[menu.id] = true
      }
    }
    return initial
  })
  const [openScopes, setOpenScopes] = useState<Record<string, boolean>>({})
  const [validation, setValidation] = useState<Record<string, string>>({})
  const [previewOpen, setPreviewOpen] = useState(false)
  const mutation = useWorkspaceMutation((value: ProfileInput) => api.saveProfile(value, profileId))

  const grants = useMemo(() => profileDraftToGrants(draft), [draft])
  const stats = useMemo(() => countPermissionStats(draft.rules), [draft.rules])
  const enabledAreas = useMemo(() => new Set<string>(state.settings.enabledAreas), [state.settings.enabledAreas])
  const query = normalize(search)

  const filteredGroups = useMemo(() => {
    return permissionGroups.flatMap(group => {
      const menus = group.menus.filter(menu => {
        if (onlySelected && menuSelectionStatus(menu, draft.rules) === 'unchecked') return false
        if (!query) return true
        const menuText = normalize(`${group.title} ${menu.title} ${menu.description} ${menu.submenus.map(sub => `${sub.title} ${sub.description}`).join(' ')}`)
        return menuText.includes(query)
      })
      return menus.length ? [{ ...group, menus }] : []
    })
  }, [draft.rules, onlySelected, query])

  const allExpandableIds = useMemo(
    () => allMenus.filter(menu => menu.submenus.length > 0 || menu.actions.length > 1 || menu.scopable).map(menu => menu.id),
    [],
  )
  const allExpanded = allExpandableIds.length > 0 && allExpandableIds.every(menuId => expandedMenus[menuId])

  function updateRules(updater: (current: Record<string, ResourceRuleDraft>) => Record<string, ResourceRuleDraft>) {
    setDraft(current => ({ ...current, rules: updater(current.rules) }))
  }

  function handleMenuToggle(menu: PermissionMenu, checked: boolean) {
    updateRules(current => toggleMenuSelection(menu, checked, current))
    if (checked && (menu.submenus.length > 0 || menu.actions.length > 1 || menu.scopable)) {
      setExpandedMenus(current => ({ ...current, [menu.id]: true }))
    }
  }

  function handleGroupToggle(groupIndex: number, checked: boolean) {
    const group = filteredGroups[groupIndex]
    if (!group) return
    updateRules(current => toggleGroupSelection(group, checked, current))
  }

  function toggleAllExpand() {
    const nextValue = !allExpanded
    setExpandedMenus(Object.fromEntries(allExpandableIds.map(menuId => [menuId, nextValue])))
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const payload: ProfileInput = { name, description, grants }
    const parsed = profileInputSchema.safeParse(payload)
    if (!parsed.success) {
      const issues: Record<string, string> = {}
      const expandOnError: Record<string, boolean> = {}
      const scopeOnError: Record<string, boolean> = {}
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'grants') {
          const grantIndex = Number(issue.path[1])
          const failedGrant = grants[grantIndex]
          if (failedGrant) {
            issues[failedGrant.resource] ??= issue.message
            const parentMenu = findMenuByResource(failedGrant.resource) ??
              allMenus.find(menu => menu.submenus.some(sub => sub.resource === failedGrant.resource))
            if (parentMenu) expandOnError[parentMenu.id] = true
            scopeOnError[failedGrant.resource] = true
          }
        } else {
          const key = String(issue.path[0])
          issues[key] ??= issue.message
        }
      }
      setExpandedMenus(current => ({ ...current, ...expandOnError }))
      setOpenScopes(current => ({ ...current, ...scopeOnError }))
      setValidation(issues)
      return
    }
    setValidation({})
    try {
      await mutation.mutateAsync(parsed.data)
      const message = profileId ? 'Perfil atualizado.' : duplicateName ? 'Perfil duplicado.' : 'Perfil cadastrado.'
      navigate('/perfis', { state: { notice: message } })
    } catch { /* mutation state holds the error */ }
  }

  const title = profileId
    ? 'Editar perfil de acesso'
    : duplicateName
      ? 'Duplicar perfil de acesso'
      : 'Novo perfil de acesso'
  const submitLabel = profileId ? 'Salvar alterações' : duplicateName ? 'Criar cópia' : 'Salvar perfil'
  const draftProfile: Profile = {
    id: profileId ?? 'draft',
    name: name.trim() || 'Perfil em edição',
    description,
    active: profileId ? source?.active ?? true : true,
    grants,
  }

  return (
    <form id={formId} className="profile-page" onSubmit={event => void submit(event)} noValidate>
      <div className="profile-back">
        <LinkButton to="/perfis" back>Voltar para perfis</LinkButton>
      </div>

      <PageHeading
        title={title}
        description="Marque os menus e submenus que os usuários deste perfil poderão acessar e ajuste ações e escopos."
        action={
          <div className="profile-heading-actions">
            <Button variant="outline" onClick={() => setPreviewOpen(true)}>
              <FlaskConical size={16} /> Simular acesso
            </Button>
            <Button variant="outline" onClick={() => navigate('/perfis')} disabled={mutation.isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              <Save size={16} /> {mutation.isPending ? 'Salvando…' : submitLabel}
            </Button>
          </div>
        }
      />

      <section className="panel profile-identity" aria-label="Identificação do perfil">
        <div className="form-grid">
          <Field label="Nome do perfil" error={validation.name}>
            <input
              autoFocus
              value={name}
              placeholder="Ex.: Analista Financeiro"
              aria-invalid={Boolean(validation.name)}
              onChange={event => setName(event.target.value)}
            />
          </Field>
          <Field label="Descrição (opcional)" error={validation.description}>
            <input
              value={description}
              placeholder="Para quem é este perfil?"
              aria-invalid={Boolean(validation.description)}
              onChange={event => setDescription(event.target.value)}
            />
          </Field>
        </div>
        {draft.preservedGrants.length > 0 && (
          <p className="muted">
            <Lock size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
            Este perfil mantém {draft.preservedGrants.length} regra(s) adicional(is) preservada(s) automaticamente ao salvar.
          </p>
        )}
        <ErrorText error={mutation.error} />
      </section>

      <section className="panel profile-toolbar" aria-label="Resumo e filtros de permissões">
        <div className="profile-toolbar-summary">
          <span className="tile-icon tile-mint" aria-hidden="true"><ShieldCheck size={19} /></span>
          <div>
            <strong>Visibilidade dos menus e submenus</strong>
            <small>
              {stats.activeMenus} de {stats.totalMenus} menus selecionados · {stats.activeSubmenus} de {stats.totalSubmenus} submenus ativos
            </small>
          </div>
        </div>
        <div className="profile-toolbar-controls">
          <label className="filter-search">
            <Search size={16} />
            <input
              type="search"
              aria-label="Buscar menu ou submenu"
              placeholder="Buscar menu ou submenu…"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </label>
          <div className="tabs" role="group" aria-label="Filtrar exibição">
            <button type="button" aria-pressed={!onlySelected} onClick={() => setOnlySelected(false)}>Todos</button>
            <button type="button" aria-pressed={onlySelected} onClick={() => setOnlySelected(true)}>Selecionados</button>
          </div>
          <Button variant="outline" onClick={toggleAllExpand}>
            {allExpanded ? 'Recolher tudo' : 'Expandir tudo'}
          </Button>
          <Button variant="outline" onClick={() => updateRules(() => toggleAllSelection(true))}>
            Marcar todos
          </Button>
          <Button variant="ghost" onClick={() => updateRules(() => toggleAllSelection(false))}>
            Limpar
          </Button>
        </div>
      </section>

      <div className="profile-workspace">
        <div className="profile-groups">
          {!filteredGroups.length && (
            <section className="panel">
              <Empty
                title="Nenhum menu encontrado"
                description="Ajuste o termo de busca ou desative o filtro de selecionados para visualizar todos os menus."
                action={
                  <Button variant="outline" onClick={() => { setSearch(''); setOnlySelected(false) }}>
                    Limpar filtros
                  </Button>
                }
              />
            </section>
          )}

          {filteredGroups.map((group, groupIndex) => {
            const counts = groupCounts(group, draft.rules)
            const allGroupSelected = counts.active === counts.total && group.menus.every(
              menu => menuSelectionStatus(menu, draft.rules) === 'checked',
            )

            return (
              <section key={group.id} className="panel profile-group" aria-label={group.title}>
                <div className="profile-group-head">
                  <div>
                    <div className="profile-group-title">
                      <h2>{group.title}</h2>
                      <Badge tone={counts.active > 0 ? 'green' : 'neutral'}>{counts.active}/{counts.total}</Badge>
                    </div>
                    <p>{group.description}</p>
                  </div>
                  <Button
                    variant="ghost"
                    onClick={() => handleGroupToggle(groupIndex, !allGroupSelected)}
                  >
                    {allGroupSelected ? 'Limpar grupo' : 'Marcar grupo'}
                  </Button>
                </div>

                <div className="profile-menu-grid">
                  {group.menus.map(menu => (
                    <MenuCard
                      key={menu.id}
                      menu={menu}
                      rules={draft.rules}
                      expanded={Boolean(expandedMenus[menu.id])}
                      openScopes={openScopes}
                      errors={validation}
                      areaDisabled={areaSet.has(menu.resource) && !enabledAreas.has(menu.resource as AreaId)}
                      onToggleExpand={() => setExpandedMenus(current => ({ ...current, [menu.id]: !current[menu.id] }))}
                      onToggleMenu={checked => handleMenuToggle(menu, checked)}
                      onToggleSubmenu={(submenuItem, checked) =>
                        updateRules(current => toggleSubmenuSelection(menu, submenuItem, checked, current))
                      }
                      onToggleAction={(resource, action, checked, submenuItem) =>
                        updateRules(current => setResourceAction(menu, resource, action, checked, current, submenuItem))
                      }
                      onToggleScope={resource => setOpenScopes(current => ({ ...current, [resource]: !current[resource] }))}
                      onScopeChange={(resource, scope) => updateRules(current => setResourceScope(resource, scope, current))}
                      onExpiryChange={(resource, expiresOn) => updateRules(current => setResourceExpiry(resource, expiresOn, current))}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>

        <ProfileNavPreview
          draftProfile={draftProfile}
          stats={stats}
          preservedCount={draft.preservedGrants.length}
          onSimulate={() => setPreviewOpen(true)}
        />
      </div>

      <div className="profile-footer-bar">
        <span className="muted">
          {grants.length === 0
            ? 'Este perfil ainda não concede permissões.'
            : `${grants.length} ${grants.length === 1 ? 'regra configurada' : 'regras configuradas'} para salvamento.`}
        </span>
        <div className="profile-heading-actions">
          <Button variant="outline" onClick={() => navigate('/perfis')} disabled={mutation.isPending}>
            Cancelar
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            <Save size={16} /> {mutation.isPending ? 'Salvando…' : submitLabel}
          </Button>
        </div>
      </div>

      {previewOpen && (
        <Modal title="Simulação de acesso" description={draftProfile.name} onClose={() => setPreviewOpen(false)} wide>
          <div className="form-body">
            <Preview profile={draftProfile} />
          </div>
        </Modal>
      )}
    </form>
  )
}
