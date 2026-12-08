import { describe, expect, it } from 'vitest'
import { profileActions, scopableResource } from './authorization'
import { resourceById } from './catalog'
import { profileInputSchema, type Grant } from './model'
import {
  allMenus,
  countPermissionStats,
  grantsToProfileDraft,
  menuSelectionStatus,
  permissionGroups,
  profileDraftToGrants,
  setResourceAction,
  setResourceExpiry,
  setResourceScope,
  toggleAllSelection,
  toggleMenuSelection,
  toggleSubmenuSelection,
} from './profile-menu'

describe('catálogo de menus e submenus de perfil', () => {
  it('mantém todos os menus e submenus alinhados ao catálogo e às ações permitidas', () => {
    for (const menu of allMenus) {
      expect(resourceById.has(menu.resource)).toBe(true)
      const allowed = profileActions[menu.resource]
      expect(allowed).toBeDefined()
      expect(menu.actions.every(action => allowed?.includes(action))).toBe(true)
      expect(menu.scopable).toBe(menu.gateOnly ? false : scopableResource(menu.resource))

      for (const sub of menu.submenus) {
        expect(resourceById.has(sub.resource)).toBe(true)
        const subAllowed = profileActions[sub.resource]
        expect(subAllowed).toBeDefined()
        expect(sub.actions.every(action => subAllowed?.includes(action))).toBe(true)
      }
    }
  })

  it('ativa automaticamente o menu pai e dependências ao marcar um submenu', () => {
    const financeMenu = allMenus.find(menu => menu.id === 'financeiro')!
    const billingSub = financeMenu.submenus.find(sub => sub.resource === 'projetos.faturamento')!

    const rules = toggleSubmenuSelection(financeMenu, billingSub, true, {})
    expect(rules.financeiro?.actions).toEqual(['read'])
    expect(rules.projetos?.actions).toEqual(['read'])
    expect(rules['projetos.faturamento']?.actions).toEqual(['read'])
    expect(menuSelectionStatus(financeMenu, rules)).toBe('partial')

    const cleared = toggleSubmenuSelection(financeMenu, billingSub, false, rules)
    expect(cleared.financeiro).toBeUndefined()
    expect(cleared['projetos.faturamento']).toBeUndefined()
    expect(menuSelectionStatus(financeMenu, cleared)).toBe('unchecked')
  })

  it('marca e desmarca menus completos e controla ações com leitura automática', () => {
    const projectsMenu = allMenus.find(menu => menu.id === 'projetos')!
    const checked = toggleMenuSelection(projectsMenu, true, {})
    expect(menuSelectionStatus(projectsMenu, checked)).toBe('checked')
    expect(checked.projetos?.actions).toEqual(['read'])
    expect(checked['projetos.horas']?.actions).toEqual(['read'])

    const hoursSub = projectsMenu.submenus.find(sub => sub.resource === 'projetos.horas')!
    const withApprove = setResourceAction(projectsMenu, hoursSub.resource, 'approve', true, checked, hoursSub)
    expect(withApprove['projetos.horas']?.actions).toEqual(['read', 'approve'])

    const withoutRead = setResourceAction(projectsMenu, hoursSub.resource, 'read', false, withApprove, hoursSub)
    expect(withoutRead['projetos.horas']).toBeUndefined()
    expect(menuSelectionStatus(projectsMenu, withoutRead)).toBe('partial')

    const unchecked = toggleMenuSelection(projectsMenu, false, withoutRead)
    expect(menuSelectionStatus(projectsMenu, unchecked)).toBe('unchecked')
  })

  it('preserva escopo ABAC, vigência e regras legadas no ciclo grants <-> draft', () => {
    const original: Grant[] = [
      { resource: 'dashboard', actions: ['read'], scope: [], expiresOn: '' },
      {
        resource: 'financeiro.lancamentos',
        actions: ['read', 'approve'],
        scope: [{ dimension: 'department', mode: 'subject' }],
        expiresOn: '2026-12-31',
      },
      { resource: 'diretoria', actions: ['read'], scope: [], expiresOn: '' },
    ]

    const draft = grantsToProfileDraft(original)
    expect(draft.preservedGrants).toHaveLength(1)
    expect(draft.preservedGrants[0].resource).toBe('diretoria')

    const scopedRules = setResourceScope(
      'financeiro.lancamentos',
      [{ dimension: 'company', mode: 'value', value: 'hammer' }],
      draft.rules,
    )
    const updatedRules = setResourceExpiry('financeiro.lancamentos', '2027-01-15', scopedRules)
    const grants = profileDraftToGrants({ ...draft, rules: updatedRules })

    expect(grants).toEqual([
      { resource: 'dashboard', actions: ['read'], scope: [], expiresOn: '' },
      {
        resource: 'financeiro.lancamentos',
        actions: ['read', 'approve'],
        scope: [{ dimension: 'company', mode: 'value', value: 'hammer' }],
        expiresOn: '2027-01-15',
      },
      { resource: 'diretoria', actions: ['read'], scope: [], expiresOn: '' },
    ])

    const parsed = profileInputSchema.safeParse({ name: 'Financeiro', description: 'Teste', grants })
    expect(parsed.success).toBe(true)
  })

  it('calcula estatísticas e valida o perfil completo gerado por Marcar todos', () => {
    const allRules = toggleAllSelection(true)
    const stats = countPermissionStats(allRules)
    expect(stats.activeMenus).toBe(permissionGroups.reduce((sum, group) => sum + group.menus.length, 0))
    expect(stats.activeSubmenus).toBe(stats.totalSubmenus)

    const grants = profileDraftToGrants({ rules: allRules, preservedGrants: [] })
    const parsed = profileInputSchema.safeParse({ name: 'Acesso Amplo', description: '', grants })
    expect(parsed.success).toBe(true)
  })
})
