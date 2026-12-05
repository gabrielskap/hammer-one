import { lazy, useEffect, useRef, type ComponentType } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { pilotMode, stateKey, useWorkspace } from '../api/client'
import { ApiIssue } from '../api/http-demo'
import { pilotClient } from '../api/pilot-client'
import { storageKey } from '../api/mock'
import { userAccess } from '../domain/access'
import { areas, type AreaId } from '../domain/catalog'
import { workspaceBooks } from '../domain/books'
import type { DemoState, User } from '../domain/model'
import type { PilotAuthentication } from '../domain/pilot'
import { Dashboard } from '../features/dashboard/Dashboard'
import { Users } from '../features/admin/Users'
import { Approvals, Audit } from '../features/workspace/Activity'
import { ModuleCatalog, PlannedModule } from '../features/workspace/Modules'
import { Button, Empty, ErrorText, LinkButton, Loading } from '../ui/components'
import { Workspace, useApp, type WorkspaceContext } from './context'
import { Login } from './Login'
import { PilotLogin } from './PilotLogin'
import { visibleLinks } from './navigation'
import { expiredSession, setSession, useSession } from './session'
import { Shell } from './Shell'
import { useTheme } from './theme'

const Profiles = lazy(() => import('../features/admin/Profiles').then(module => ({ default: module.Profiles })))
const Organization = lazy(() => import('../features/admin/Organization').then(module => ({ default: module.Organization })))
const Settings = lazy(() => import('../features/admin/Settings').then(module => ({ default: module.Settings })))
const RecordPage = lazy(() => import('../features/records/Records').then(module => ({ default: module.Records })))
const demoPages: Partial<Record<AreaId, ComponentType>> = {
  projetos: lazy(() => import('../features/projects/Projects').then(module => ({ default: module.Projects }))),
  importacoes: lazy(() => import('../features/imports/Imports').then(module => ({ default: module.Imports }))),
  solicitacoes: lazy(() => import('../features/workspace/Requests').then(module => ({ default: module.Requests }))),
  relatorios: lazy(() => import('../features/reports/Reports').then(module => ({ default: module.Reports }))),
  portal: lazy(() => import('../features/workspace/Portal').then(module => ({ default: module.Portal }))),
  tarefas: lazy(() => import('../features/workspace/Portal').then(module => ({ default: module.TaskCalendar }))),
}

function AccessDenied() {
  return <Empty title="Página indisponível" description="A página está desativada ou fora do acesso da conta atual." action={<LinkButton to="/modulos" back>Ver módulos disponíveis</LinkButton>} />
}

function AreaRoute() {
  const { id } = useParams()
  const { links } = useApp()
  const area = areas.find(item => item.id === id)
  if (!area) return <NotFound />
  if (!links.some(item => item.id === id)) return <AccessDenied />
  const book = workspaceBooks.find(key => key === area.id)
  if (book) return <RecordPage key={book} book={book} />
  const Page = demoPages[area.id]
  if (Page) return <Page />
  return <PlannedModule area={area} />
}

function NotFound() {
  return <Empty title="Página não encontrada" description="Confira o endereço ou volte ao workspace." action={<LinkButton to="/" back>Voltar à visão geral</LinkButton>} />
}

function DemoApp() {
  const session = useSession()
  const expired = session === expiredSession
  const workspace = useWorkspace(Boolean(session) && !expired)
  const queryClient = useQueryClient()
  const state = workspace.data
  const user = state?.users.find(item => item.id === session && item.active)

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) void queryClient.invalidateQueries({ queryKey: stateKey })
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [queryClient])

  if (!session || expired) return <Login error={expired ? 'Sua sessão expirou. Entre novamente para continuar.' : undefined} resume={expired} />
  if (workspace.isPending) return <Loading />
  if (workspace.isError && !state) return <main className="main page-stack">
    <Empty title="Workspace indisponível" description="O carregamento foi interrompido. Você pode tentar novamente." />
    <ErrorText error={workspace.error} />
    <div className="row-actions">
      <Button disabled={workspace.isFetching} onClick={() => void workspace.refetch()}>{workspace.isFetching ? 'Carregando…' : 'Tentar novamente'}</Button>
      <Button variant="outline" onClick={() => setSession('')}>Voltar à entrada</Button>
    </div>
  </main>
  if (!user || !state) return <Login error="A conta da sessão está indisponível." />
  return <WorkspaceView state={state} user={user} error={workspace.error} retry={() => void workspace.refetch()} signOut={() => setSession('')} />
}

function PilotApp() {
  const client = useQueryClient()
  const signedIn = useRef(false)
  const workspace = useQuery({
    queryKey: stateKey, queryFn: pilotClient.workspace, networkMode: 'always', refetchOnWindowFocus: 'always',
    refetchInterval: query => query.state.data && !(query.state.error instanceof ApiIssue && query.state.error.kind === 'session') ? 10_000 : false,
  })
  useEffect(() => {
    if (workspace.isSuccess) signedIn.current = true
  }, [workspace.isSuccess])
  const logout = useMutation({
    mutationFn: pilotClient.logout, networkMode: 'always',
    onSuccess: async () => {
      signedIn.current = false
      await client.resetQueries({ queryKey: stateKey })
    },
  })
  if (workspace.error instanceof ApiIssue && workspace.error.kind === 'session') {
    return <PilotLogin expired={signedIn.current} onAuthenticated={workspace.refetch} />
  }
  if (workspace.isPending) return <Loading label="Carregando piloto…" />
  const state = workspace.data?.state
  const user = state?.users.find(item => item.id === workspace.data?.userId && item.active)
  if (!state || !user) return <main className="main page-stack">
    <Empty title="Piloto indisponível" description="O servidor do piloto precisa estar acessível para carregar o workspace." />
    <ErrorText error={workspace.error} />
    <div className="row-actions"><Button disabled={workspace.isFetching} onClick={() => void workspace.refetch()}>Tentar novamente</Button></div>
  </main>
  return <WorkspaceView state={state} user={user} error={logout.error || workspace.error} retry={() => {
    if (logout.error) logout.mutate()
    else void workspace.refetch()
  }} signOut={() => { if (!logout.isPending) logout.mutate() }} busySigningOut={logout.isPending} pilot pilotAuth={workspace.data?.auth} />
}

function WorkspaceView({ state, user, error, retry, signOut, busySigningOut, pilot = false, pilotAuth }: {
  state: DemoState; user: User; error: Error | null; retry: () => void; signOut: () => void; busySigningOut?: boolean; pilot?: boolean
  pilotAuth?: PilotAuthentication
}) {
  const { theme, toggle } = useTheme()
  const links = visibleLinks(state, user, pilot ? 'pilot' : 'demo')
  const context: WorkspaceContext = {
    mode: pilot ? 'pilot' : 'demo', pilotAuth, state, user, links,
    can: (resource, action, target = {}) => userAccess(state, user, { resource, action, target }),
  }

  return <Workspace.Provider value={context}>
    <Routes>
      <Route element={<Shell key={user.id} dark={theme === 'dark'} onTheme={toggle} workspaceError={error}
        retry={retry} signOut={signOut} busySigningOut={busySigningOut} pilot={pilot} />}>
        <Route index element={context.can('dashboard', 'read') ? <Dashboard /> : <Navigate to="/modulos" replace />} />
        <Route path="modulos" element={<ModuleCatalog />} />
        <Route path="modulos/:id" element={<AreaRoute />} />
        <Route path="usuarios" element={context.can('users', 'read') ? <Users /> : <AccessDenied />} />
        <Route path="perfis" element={context.can('profiles', 'read') ? <Profiles /> : <AccessDenied />} />
        <Route path="organizacao" element={context.can('organization', 'read') ? <Organization /> : <AccessDenied />} />
        <Route path="configuracoes" element={context.can('settings', 'read') ? <Settings /> : <AccessDenied />} />
        <Route path="aprovacoes" element={links.some(link => link.id === 'approvals') ? <Approvals /> : <AccessDenied />} />
        <Route path="auditoria" element={context.can('audit', 'read') ? <Audit /> : <AccessDenied />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </Workspace.Provider>
}

export function App() { return pilotMode ? <PilotApp /> : <DemoApp /> }
