import { lazy, useEffect, useRef, type ComponentType } from 'react'
import { ServerCrash } from 'lucide-react'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { stateKey } from '../api/client'
import { ApiIssue } from '../api/errors'
import { apiClient } from '../api/http-client'
import { userAccess } from '../domain/access'
import { areas, type AreaId } from '../domain/catalog'
import { workspaceBooks } from '../domain/books'
import type { WorkspaceState, User } from '../domain/model'
import type { AuthenticationOptions } from '../domain/authorization'
import { Dashboard } from '../features/dashboard/Dashboard'
import { Approvals } from '../features/workspace/Activity'
import { Button, Empty, ErrorText, LinkButton, Loading } from '../ui/components'
import { Workspace, useApp, type WorkspaceContext } from './context'
import { LgpdGate } from './LgpdGate'
import { Login } from './Login'
import { areaPath, companySettingsPath, visibleLinks } from './navigation'
import { currentGroup, groupOperations, visibleGroups } from './sectors'
import { Shell } from './Shell'
import { useTheme } from './theme'

const Audit = lazy(() => import('../features/audit/Audit').then(module => ({ default: module.Audit })))
const Users = lazy(() => import('../features/admin/Users').then(module => ({ default: module.Users })))
const Profiles = lazy(() => import('../features/admin/Profiles').then(module => ({ default: module.Profiles })))
const ProfileFormPage = lazy(() => import('../features/admin/ProfileFormPage').then(module => ({ default: module.ProfileFormPage })))
const Settings = lazy(() => import('../features/admin/Settings').then(module => ({ default: module.Settings })))
const RecordPage = lazy(() => import('../features/records/Records').then(module => ({ default: module.Records })))
const ProjectOperation = lazy(() => import('../features/projects/Projects').then(module => ({ default: module.ProjectOperation })))
const areaPages: Partial<Record<AreaId, ComponentType>> = {
  projetos: lazy(() => import('../features/projects/Projects').then(module => ({ default: module.Projects }))),
  importacoes: lazy(() => import('../features/imports/Imports').then(module => ({ default: module.Imports }))),
  solicitacoes: lazy(() => import('../features/workspace/Requests').then(module => ({ default: module.Requests }))),
  relatorios: lazy(() => import('../features/reports/Reports').then(module => ({ default: module.Reports }))),
  portal: lazy(() => import('../features/workspace/Portal').then(module => ({ default: module.Portal }))),
  tarefas: lazy(() => import('../features/workspace/Portal').then(module => ({ default: module.TaskCalendar }))),
}

/** Módulos com modelo próprio no servidor; substituem o cadastro genérico de registros. */
const modulePages: Partial<Record<AreaId, ComponentType<{ kind?: string }>>> = {
  financeiro: lazy(() => import('../features/finance/FinancePage').then(module => ({ default: module.FinancePage }))),
  compras: lazy(() => import('../features/finance/PurchasesPage').then(module => ({ default: module.PurchasesPage }))),
  contratos: lazy(() => import('../features/contracts/ContractsPage').then(module => ({ default: module.ContractsPage }))),
  comercial: lazy(() => import('../features/contracts/CrmPage').then(module => ({ default: module.CrmPage }))),
  'rh-dp': lazy(() => import('../features/people/PeoplePage').then(module => ({ default: module.PeoplePage }))),
}

function AccessDenied() {
  const { links, navigation } = useApp()
  const destination = links.find(item => item.id === 'dashboard') ?? navigation.flatMap(groupOperations)[0]
  return <Empty title="Página indisponível" description="A página está desativada ou fora do acesso da conta atual."
    action={destination && <LinkButton to={destination.path} back>Voltar à navegação</LinkButton>} />
}

function AreaRoute() {
  const { id } = useParams()
  const { links, navigation } = useApp()
  const { pathname, search } = useLocation()
  const area = areas.find(item => item.id === id)
  if (!area) return <NotFound />
  if (!links.some(item => item.id === id)) return <AccessDenied />
  const params = new URLSearchParams(search)
  if (area.id === 'comercial' && params.get('operacao') === 'oportunidades') {
    params.delete('operacao')
    return <Navigate to={{ pathname, search: params.toString() }} replace />
  }
  if (area.id === 'comercial' && params.get('operacao') === 'contatos') {
    params.set('operacao', 'clientes')
    return <Navigate to={{ pathname, search: params.toString() }} replace />
  }
  if (area.id === 'compras' && params.get('operacao') === 'solicitacoes') {
    params.delete('operacao')
    return <Navigate to={{ pathname, search: params.toString() }} replace />
  }
  if (area.id === 'rh-dp' && params.get('operacao') === 'visao-geral') {
    return <Navigate to={areaPath('rh-dp')} replace />
  }
  if (area.id === 'financeiro' && params.get('operacao') === 'visao-geral') {
    return <Navigate to={areaPath('financeiro')} replace />
  }
  const operation = currentGroup(navigation, pathname, search)?.operation
  if (params.has('operacao') && !operation) return <AccessDenied />
  if (operation?.projectBook) return <ProjectOperation key={operation.slug} book={operation.projectBook} title={operation.name} />
  const ModulePage = modulePages[area.id]
  if (ModulePage) return <ModulePage key={operation?.slug ?? ''} kind={operation?.kind} />
  const book = workspaceBooks.find(key => key === area.id)
  if (book) return <RecordPage key={`${book}:${operation?.slug ?? ''}`} book={book} kind={operation?.kind}
    title={operation?.kind ? operation.name : undefined} />
  const Page = areaPages[area.id]
  return Page ? <Page /> : <AccessDenied />
}

function SettingsRoute() {
  const { can } = useApp()
  const { search } = useLocation()
  const { '*': subpath } = useParams()
  const section = subpath || new URLSearchParams(search).get('operacao')
  if (section !== 'empresa' && section !== 'integracoes' && section !== 'lgpd') {
    return <Navigate to={companySettingsPath} replace />
  }
  if (subpath) {
    return <Navigate to={'/configuracoes?' + new URLSearchParams({ operacao: section })} replace />
  }
  return can('settings', 'read') ? <Settings section={section} /> : <AccessDenied />
}

function LegacyArea() {
  const { id } = useParams()
  const { search } = useLocation()
  return id ? <Navigate to={{ pathname: areaPath(id), search }} replace /> : <Navigate to="/" replace />
}

function NotFound() {
  return <Empty title="Página não encontrada" description="Confira o endereço ou volte ao workspace." action={<LinkButton to="/" back>Voltar à visão geral</LinkButton>} />
}

/** Tela exibida quando a API não responde. Em desenvolvimento, indica como iniciar o servidor local. */
function ServerUnavailable({ error, retrying, retry }: { error: Error | null; retrying: boolean; retry: () => void }) {
  return <main className="server-unavailable">
    <section className="panel server-unavailable-card" role="alert">
      <span className="tile-icon tile-mint"><ServerCrash size={24} aria-hidden="true" /></span>
      <h1>Hammer One indisponível</h1>
      <p>Não foi possível carregar o ambiente de trabalho. Verifique a conexão e tente novamente.</p>
      <ErrorText error={error} />
      {import.meta.env.DEV && <p className="muted server-unavailable-hint">
        Ambiente de desenvolvimento: a API não respondeu em <code>/api</code>. Configure o banco em <code>.env.local</code> e
        inicie tudo com <code>npm run dev</code>, ou apenas a API com <code>npm run dev:api</code>. Veja o README.
      </p>}
      <Button disabled={retrying} onClick={retry}>{retrying ? 'Tentando…' : 'Tentar novamente'}</Button>
    </section>
  </main>
}

export function App() {
  const client = useQueryClient()
  const signedIn = useRef(false)
  const workspace = useQuery({
    queryKey: stateKey, queryFn: apiClient.workspace, networkMode: 'always', refetchOnWindowFocus: 'always',
    // O workspace inteiro é recarregado a cada minuto e ao voltar à aba. Escritas já invalidam a consulta, e qualquer chamada
    // com a sessão revogada leva ao login; um intervalo curto multiplicaria a carga do servidor pelo número de abas abertas.
    refetchInterval: query => query.state.data && !(query.state.error instanceof ApiIssue && query.state.error.kind === 'session') ? 60_000 : false,
  })
  useEffect(() => {
    if (workspace.isSuccess) signedIn.current = true
  }, [workspace.isSuccess])
  const logout = useMutation({
    mutationFn: apiClient.logout, networkMode: 'always',
    onSuccess: async () => {
      signedIn.current = false
      await client.resetQueries({ queryKey: stateKey })
    },
  })
  if (workspace.error instanceof ApiIssue && workspace.error.kind === 'session') {
    return <Login expired={signedIn.current} onAuthenticated={workspace.refetch} />
  }
  if (workspace.isPending) return <Loading label="Carregando o Hammer One…" />
  const state = workspace.data?.state
  const user = state?.users.find(item => item.id === workspace.data?.userId && item.active)
  if (!state || !user) return <ServerUnavailable error={workspace.error} retrying={workspace.isFetching} retry={() => void workspace.refetch()} />
  return <WorkspaceView state={state} user={user} error={logout.error || workspace.error} retry={() => {
    if (logout.error) logout.mutate()
    else void workspace.refetch()
  }} signOut={() => { if (!logout.isPending) logout.mutate() }} busySigningOut={logout.isPending} authOptions={workspace.data?.auth} />
}

function WorkspaceView({ state, user, error, retry, signOut, busySigningOut, authOptions }: {
  state: WorkspaceState; user: User; error: Error | null; retry: () => void; signOut: () => void; busySigningOut?: boolean
  authOptions?: AuthenticationOptions
}) {
  const { theme, toggle } = useTheme()
  const links = visibleLinks(state, user)
  const can: WorkspaceContext['can'] = (resource, action, target = {}) => userAccess(state, user, { resource, action, target })
  const navigation = visibleGroups(links, state, can)
  const firstOperation = navigation.flatMap(groupOperations)[0]
  const context: WorkspaceContext = { authOptions, state, user, links, can, navigation }

  if (state.lgpdPrompt?.pending) {
    return <Workspace.Provider value={context}>
      <LgpdGate prompt={state.lgpdPrompt} userName={user.name} signOut={signOut} busySigningOut={busySigningOut} />
    </Workspace.Provider>
  }

  return <Workspace.Provider value={context}>
    <Routes>
      <Route element={<Shell key={user.id} dark={theme === 'dark'} onTheme={toggle} workspaceError={error}
        retry={retry} signOut={signOut} busySigningOut={busySigningOut} />}>
        <Route index element={can('dashboard', 'read') ? <Dashboard /> : firstOperation ? <Navigate to={firstOperation.path} replace /> :
          <Empty title="Nenhum setor disponível" description="A administração pode revisar as permissões da sua conta." />} />
        <Route path="setores/:id" element={<AreaRoute />} />
        <Route path="planejamento/*" element={<Navigate to="/" replace />} />
        <Route path="modulos" element={<Navigate to="/" replace />} />
        <Route path="modulos/:id" element={<LegacyArea />} />
        <Route path="usuarios" element={context.can('users', 'read') ? <Users /> : <AccessDenied />} />
        <Route path="perfis" element={context.can('profiles', 'read') ? <Profiles /> : <AccessDenied />} />
        <Route path="perfis/novo" element={context.can('profiles', 'create') ? <ProfileFormPage /> : <AccessDenied />} />
        <Route path="perfis/:id/editar" element={context.can('profiles', 'update') ? <ProfileFormPage /> : <AccessDenied />} />
        <Route path="organizacao/*" element={<Navigate to={companySettingsPath} replace />} />
        <Route path="configuracoes/*" element={<SettingsRoute />} />
        <Route path="aprovacoes" element={links.some(link => link.id === 'approvals') ? <Approvals /> : <AccessDenied />} />
        <Route path="auditoria" element={context.can('audit', 'read') ? <Audit /> : <AccessDenied />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </Workspace.Provider>
}
