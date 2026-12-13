import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer as serverSocket } from 'node:net'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { createServer as viteServer } from 'vite'
import { seedExamples, viewerEmail } from './fixtures.mjs'
import { testIdentityProvider } from './oidc-provider.mjs'

const adminEmail = 'admin@teste.hammer.example'
const postgres = (process.env.HAMMER_TEST_DATABASE_URL ?? process.env.HAMMER_TEST_DATABASE_URL)
const adminPassword = (process.env.HAMMER_TEST_ADMIN_PASSWORD ?? process.env.HAMMER_ADMIN_PASSWORD)
const viewerPassword = (process.env.HAMMER_TEST_VIEWER_PASSWORD ?? process.env.HAMMER_VIEWER_PASSWORD)
const run = promisify(execFile)

if (!postgres || !adminPassword || !viewerPassword) {
  throw new Error('Configure o banco descartável HAMMER_TEST_DATABASE_URL e as senhas HAMMER_TEST_ADMIN_PASSWORD e HAMMER_TEST_VIEWER_PASSWORD.')
}

// O limite de tentativas é persistido no banco; a suíte faz muitos logins seguidos a partir do mesmo endereço.
const environment = { ...process.env, HAMMER_DATABASE_URL: postgres, HAMMER_COOKIE_SECURE: '0', HAMMER_AUTH_MODE: 'password',
  HAMMER_LOGIN_LIMIT: '1000', HAMMER_ADMIN_NAME: 'Lucas Almeida', HAMMER_ADMIN_EMAIL: adminEmail, HAMMER_ADMIN_PASSWORD: adminPassword }
const built = 'server/dist/server/src'
const credentials = (role) => role === 'admin'
  ? { email: adminEmail, password: adminPassword } : { email: viewerEmail, password: viewerPassword }

async function chooseOption(page, control, name) {
  await control.click()
  await page.getByRole('listbox').getByRole('option', { name, exact: true }).click()
}

async function enterDate(page, control, date) {
  await control.click()
  const calendar = page.getByRole('dialog', { name: /^Calendário:/ })
  if (date) {
    await calendar.getByRole('textbox', { name: /^Digitar data/ }).fill(date)
    await calendar.getByRole('button', { name: 'Aplicar', exact: true }).click()
  } else {
    await calendar.getByRole('button', { name: 'Limpar', exact: true }).click()
  }
}

async function freePort() {
  const socket = serverSocket()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  return port
}

async function startApi(settings = {}) {
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, [`${built}/main.js`], {
    env: { ...environment, ...settings, HAMMER_PORT: String(port) }, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
  })
  let errors = ''
  child.stderr.on('data', buffer => { errors += buffer.toString() })
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
  for (let retry = 0; retry < 120; retry++) {
    if (child.exitCode !== null) throw new Error(`Falha ao iniciar a API. ${errors}`)
    try {
      const response = await fetch(`${url}/api/workspace`)
      if (response.status === 401) return { url, stop }
    } catch { /* aguarda o processo aceitar conexões */ }
    await delay(100)
  }
  await stop()
  throw new Error('A API não ficou disponível para o teste.')
}

function http(origin) {
  return (path, { method = 'GET', cookie, body } = {}) => fetch(`${origin}/api/${path}`, {
    method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function authenticate(request, role) {
  const response = await request('auth/login', { method: 'POST', body: typeof role === 'string' ? credentials(role) : role })
  assert.equal(response.status, 204)
  const header = response.headers.get('set-cookie')
  assert.match(header, /HttpOnly/i)
  assert.match(header, /SameSite=Strict/i)
  return header.split(';')[0]
}

test('Hammer One completo com PostgreSQL, API e navegador', { timeout: 120000 }, async t => {
  await run(process.execPath, [`${built}/migrate.js`], { env: environment })
  await run(process.execPath, [`${built}/migrate.js`], { env: environment })
  await run(process.execPath, [`${built}/seed.js`], { env: environment })
  await seedExamples(postgres, viewerPassword)

  let api = await startApi()
  try {
    await t.test('valida autenticação, escopo, autoria e persistência após reiniciar a API', async () => {
      const request = http(api.url)
      const project = {
        name: 'Projeto de integração', code: `CI-${randomUUID().slice(0, 8)}`, parentId: 'test-team', ownerId: 'test-viewer',
        startsOn: '2030-01-01', dueOn: '2030-01-20', description: 'Projeto fictício de teste.',
      }
      assert.equal((await request('workspace')).status, 401)
      assert.deepEqual(await (await request('auth/options')).json(), { password: true, issuer: null })
      assert.equal((await request('auth/corporate/start')).status, 404)
      assert.equal((await request('auth/login', { method: 'POST', body: { email: adminEmail, password: viewerPassword } })).status, 401)
      const viewerCookie = await authenticate(request, 'viewer')
      const adminCookie = await authenticate(request, 'admin')
      const view = await (await request('workspace', { cookie: viewerCookie })).json()
      assert.equal(view.userId, 'test-viewer')
      assert(view.state.org.some(unit => unit.id === 'test-horizonte'))
      assert(!view.state.org.some(unit => unit.id === 'test-project-admin'))
      assert(!view.state.projectTasks.some(task => task.id === 'test-task-private'))
      assert(!view.state.users.some(user => 'password_hash' in user))
      assert.equal((await request('projects', { method: 'POST', cookie: viewerCookie, body: { ...project, actor: 'hammer-initial-admin' } })).status, 403)
      assert.equal((await request('projects', { method: 'POST', cookie: adminCookie, body: { ...project, dueOn: '2029-12-31' } })).status, 400)
      assert.equal((await request('projects', { method: 'POST', cookie: adminCookie, body: project })).status, 204)
      assert.equal((await request('projects', { method: 'POST', cookie: adminCookie, body: project })).status, 409)
      const created = await (await request('workspace', { cookie: adminCookie })).json()
      const id = created.state.org.find(unit => unit.code === project.code).id
      const task = { title: 'Validar o cronograma', description: '', assigneeId: 'test-viewer', dueOn: '2030-01-10', status: 'todo' }
      assert.equal((await request(`projects/${id}/tasks`, { method: 'POST', cookie: adminCookie, body: task })).status, 204)
      const assigned = await (await request('workspace', { cookie: adminCookie })).json()
      const taskId = assigned.state.projectTasks.find(item => item.projectId === id).id
      const movePath = `projects/${id}/tasks/${taskId}/status`
      assert.equal((await request(movePath, { method: 'PATCH', cookie: viewerCookie, body: { status: 'done' } })).status, 403)
      assert.equal((await request(`projects/test-horizonte/tasks/${taskId}/status`, { method: 'PATCH', cookie: adminCookie, body: { status: 'done' } })).status, 404)
      assert.equal((await request(movePath, { method: 'PATCH', cookie: adminCookie, body: { status: 'done' } })).status, 204)
      assert.equal((await request('auth/logout', { method: 'POST', cookie: adminCookie, body: {} })).status, 204)
      await api.stop()
      api = await startApi()
      const read = http(api.url)
      assert.equal((await read('workspace', { cookie: adminCookie })).status, 401)
      const persisted = await (await read('workspace', { cookie: viewerCookie })).json()
      assert.equal(persisted.state.projectTasks.find(item => item.id === taskId).status, 'done')
      assert.equal(persisted.state.activity.length, 0)
      const newAdmin = await authenticate(read, 'admin')
      const audit = await (await read('workspace', { cookie: newAdmin })).json()
      assert(audit.state.activity.some(event => event.title === 'Tarefa concluída' && event.detail.includes('Lucas Almeida')))
      const filters = new URLSearchParams({ categories: 'tasks,projects', action: 'update', search: 'cronograma', author: audit.userId })
      const page = await (await read('audit?' + filters, { cookie: newAdmin })).json()
      const event = page.events.find(item => item.entityId === taskId)
      assert(event)
      assert.equal(event.actor.name, 'Lucas Almeida')
      assert.deepEqual(event.changes, [{ field: 'Situação', before: 'A fazer', after: 'Concluída' }])
      assert.equal(page.total, 1)
      assert.equal((await read('audit?' + filters, { cookie: viewerCookie })).status, 403)
      const print = await (await read('audit/print?' + filters, { cookie: newAdmin })).json()
      assert.deepEqual(print.events, page.events)
      const csv = await (await read('audit/export?' + filters, { cookie: newAdmin })).text()
      assert(csv.includes(event.id) && csv.includes(event.entityId) && csv.includes(event.actor.name))
    })

    await t.test('isola unidades, aplica escopo de escrita e revoga sessões', async () => {
      const request = http(api.url)
      const adminCookie = await authenticate(request, 'admin')
      const suffix = randomUUID().slice(0, 8)
      const read = async (cookie = adminCookie) => (await (await request('workspace', { cookie })).json()).state
      const send = async (path, body, { method = 'POST', cookie = adminCookie, expected = 204 } = {}) => {
        const response = await request(path, { method, cookie, body })
        assert.equal(response.status, expected, `${method} ${path}: ${await response.text()}`)
      }
      const setActive = (section, id, active, expected = 204) =>
        send(`directory/${section}/${id}/active`, { active }, { method: 'PATCH', expected })
      const scope = [{ dimension: 'unit', mode: 'subject' }]
      const profile = { name: `Operador por unidade ${suffix}`, description: '', grants: [
        { resource: 'dashboard', actions: ['read'], scope: [], expiresOn: '' },
        { resource: 'projetos', actions: ['read', 'create', 'update'], scope, expiresOn: '' },
        { resource: 'projetos.tarefas', actions: ['read', 'create', 'update'], scope: [...scope, { dimension: 'owner', mode: 'subject' }], expiresOn: '' },
        { resource: 'projetos.horas', actions: ['read', 'create', 'update'], scope: [...scope, { dimension: 'owner', mode: 'subject' }], expiresOn: '' },
      ] }
      await send('directory/profiles', profile)
      const profileId = (await read()).profiles.find(item => item.name === profile.name).id
      await send('directory/profiles/admin', profile, { method: 'PUT', expected: 403 })
      await send(`directory/profiles/${profileId}`, { ...profile, description: 'Escopo em homologação' }, { method: 'PUT' })
      await setActive('users', 'hammer-initial-admin', false, 409)
      await setActive('profiles', 'admin', false, 403)
      const accounts = []
      for (const label of ['A', 'B']) {
        const code = `UN-${label}-${suffix}`
        await send('imports', {
          destination: 'units', format: 'csv', unitType: 'department', parentId: 'hammer-company',
          rows: [{ code, name: 'Unidade ' + label + ' ' + suffix, description: '' }],
        }, { expected: 200 })
        const unitId = (await read()).org.find(unit => unit.code === code).id
        const input = { name: `Pessoa ${label} ${suffix}`, email: `${label.toLowerCase()}-${suffix}@teste.hammer.example`,
          password: randomUUID(), organizationId: unitId, profileIds: [profileId] }
        await send('directory/users', input)
        const { id } = (await read()).users.find(item => item.email === input.email)
        const cookie = await authenticate(request, input)
        const project = { name: `Projeto ${label} ${suffix}`, code: `PJ-${label}-${suffix}`, parentId: unitId, ownerId: id, startsOn: '', dueOn: '', description: '' }
        await send('projects', project, { cookie })
        const projectId = (await read(cookie)).projectPlans.find(item => item.ownerId === id).projectId
        const task = { title: `Entrega ${label}`, description: '', assigneeId: id, dueOn: '', status: 'todo' }
        await send(`projects/${projectId}/tasks`, task, { cookie })
        const taskId = (await read(cookie)).projectTasks.find(item => item.title === task.title).id
        const hours = { title: `Horas ${label} ${suffix}`, kind: 'Reunião', number: '1,25', date: '2030-01-10', detail: 'Registro fictício' }
        const hoursPath = `projects/${projectId}/hours`
        await send(hoursPath, { ...hours, ownerId: 'hammer-initial-admin' }, { cookie, expected: 400 })
        await send(hoursPath, { ...hours, date: '' }, { cookie, expected: 400 })
        await send(hoursPath, { ...hours, number: '24,01' }, { cookie, expected: 400 })
        await send(hoursPath, hours, { cookie })
        const record = (await read(cookie)).workRecords.find(item => item.title === hours.title)
        assert.equal(record.ownerId, id)
        assert.equal(record.number, '1.25')
        accounts.push({ ...input, id, cookie, unitId, project, projectId, task, taskId, hours, hoursId: record.id })
      }
      const [first, second] = accounts
      for (const [own, other] of [[first, second], [second, first]]) {
        const workspace = await read(own.cookie)
        assert.deepEqual(workspace.projectPlans.map(plan => plan.projectId), [own.projectId])
        assert.deepEqual(workspace.projectTasks.map(task => task.id), [own.taskId])
        assert.deepEqual(workspace.workRecords.map(record => record.id), [own.hoursId])
        assert(!workspace.org.some(unit => unit.id === other.unitId || unit.id === other.projectId))
        assert(!workspace.users.some(user => user.id === other.id))
        await send('directory/users', { ...other, actor: 'hammer-initial-admin' }, { cookie: own.cookie, expected: 403 })
        await send(`projects/${other.projectId}/tasks/${other.taskId}/status`, { status: 'done' }, { method: 'PATCH', cookie: own.cookie, expected: 403 })
        await send(`projects/${own.projectId}`, { ...own.project, parentId: other.unitId }, { method: 'PUT', cookie: own.cookie, expected: 403 })
        await send(`projects/${own.projectId}/tasks/${own.taskId}`, { ...own.task, assigneeId: other.id }, { method: 'PUT', cookie: own.cookie, expected: 403 })
        await send(`projects/${own.projectId}/tasks/${own.taskId}/status`, { status: 'done' }, { method: 'PATCH', cookie: own.cookie })
        await send(`projects/${other.projectId}/hours`, own.hours, { cookie: own.cookie, expected: 403 })
        await send(`projects/${own.projectId}/hours/${other.hoursId}`, own.hours, { method: 'PUT', cookie: own.cookie, expected: 403 })
        await send(`projects/${own.projectId}/hours/${own.hoursId}`, { ...own.hours, number: '1,50' }, { method: 'PUT', cookie: own.cookie })
        assert.equal((await read(own.cookie)).workRecords.find(record => record.id === own.hoursId).number, '1.50')
      }
      await setActive('units', first.unitId, false, 400)
      await setActive('users', first.id, false)
      assert.equal((await request('workspace', { cookie: first.cookie })).status, 401)
      await send('auth/login', { email: first.email, password: first.password }, { expected: 401 })
      await setActive('users', first.id, true)
      assert.equal((await request('workspace', { cookie: first.cookie })).status, 401)
      const newCookie = await authenticate(request, first)
      await setActive('profiles', profileId, false)
      assert.equal((await request('workspace', { cookie: newCookie })).status, 401)
      assert.equal((await request('workspace', { cookie: second.cookie })).status, 401)
      await setActive('profiles', profileId, true)
      assert.equal((await request('workspace', { cookie: newCookie })).status, 401)
      const history = (await read()).activity
      assert(history.some(event => event.category === 'users' && event.title === 'Usuário desativado' && event.detail === `${first.name} · Lucas Almeida`))
      assert(history.some(event => event.category === 'tasks' && event.title === 'Tarefa concluída' && event.detail.endsWith(first.name)))
      assert(history.some(event => event.category === 'profiles' && event.title === 'Perfil reativado' && event.detail.endsWith('Lucas Almeida')))
      assert(history.some(event => event.category === 'imports' && event.title === 'Importação registrada' && event.detail.endsWith('Lucas Almeida')))
      assert(history.some(event => event.category === 'hours' && event.title === 'Apontamento atualizado' && event.detail.endsWith(first.name)))
      assert(!JSON.stringify(history).includes(first.password))

      // Conta com e-mail real e senha local: troca da própria senha encerra as demais sessões e registra auditoria.
      const real = { name: `Pessoa real ${suffix}`, email: `pessoa.${suffix}@empresa.com.br`, password: randomUUID(),
        organizationId: first.organizationId, profileIds: [profileId] }
      await send('directory/users', real)
      const current = await authenticate(request, real)
      const other = await authenticate(request, real)
      const nextPassword = randomUUID()
      await send('auth/password', { currentPassword: 'senha-incorreta', newPassword: nextPassword }, { cookie: current, expected: 400 })
      await send('auth/password', { currentPassword: real.password, newPassword: 'curta' }, { cookie: current, expected: 400 })
      await send('auth/password', { currentPassword: real.password, newPassword: nextPassword }, { cookie: current })
      assert.equal((await request('workspace', { cookie: current })).status, 200)
      assert.equal((await request('workspace', { cookie: other })).status, 401)
      await send('auth/login', { email: real.email, password: real.password }, { expected: 401 })
      await authenticate(request, { email: real.email, password: nextPassword })
      assert((await read()).activity.some(event => event.category === 'users' && event.title === 'Senha alterada pela própria conta'))
    })

    await t.test('persiste operações, revisão de solicitações, configurações e lotes de importação', async () => {
      const request = http(api.url)
      const admin = await authenticate(request, 'admin')
      const viewer = await authenticate(request, 'viewer')
      const unique = randomUUID().slice(0, 8)
      const read = async cookie => {
        const response = await request('workspace', { cookie })
        assert.equal(response.status, 200)
        return (await response.json()).state
      }
      const send = async (path, body, method = 'POST', cookie = admin, expected = 204) => {
        const response = await request(path, { method, body, cookie })
        assert.equal(response.status, expected, `${method} ${path}: ${await response.clone().text()}`)
        return expected === 200 ? response.json() : undefined
      }
      const scoped = [{ dimension: 'unit', mode: 'subject' }]
      const rule = (resource, actions, scope = []) => ({ resource, actions, scope, expiresOn: '' })
      const profile = `Operação corporativa ${unique}`
      await send('directory/profiles', { name: profile, description: '', grants: [
        rule('solicitacoes', ['read', 'create']), rule('portal', ['read']),
        rule('approvals', ['read', 'approve'], scoped), rule('documentos', ['read'], scoped),
        rule('conhecimento', ['read'], scoped), rule('importacoes', ['read', 'create']),
        rule('financeiro', ['read']), rule('financeiro.lancamentos', ['read'], scoped),
      ] })
      const profileId = (await read(admin)).profiles.find(item => item.name === profile).id
      const actorEmail = `corporativo-${unique}@teste.hammer.example`
      const account = { name: `Pessoa ${unique}`, email: actorEmail, password: randomUUID(), organizationId: 'test-ops', profileIds: [profileId] }
      await send('directory/users', account)
      const actorId = (await read(admin)).users.find(user => user.email === account.email).id
      const person = await authenticate(request, account)
      const sample = (book, kind, extra = {}) => ({
        book, title: `${book} ${unique}`, kind, projectId: '', ownerId: actorId,
        date: '2030-02-15', number: '', reference: '', status: 'tracking', detail: '', ...extra,
      })
      const finance = sample('financeiro', 'Conta a receber', { number: '120,50' })
      const privateFinance = { ...finance, title: `Financeiro de outra unidade ${unique}`, ownerId: 'hammer-initial-admin' }
      const document = sample('documentos', 'Guia', { detail: 'Conteúdo de homologação', status: 'draft' })
      const books = [
        finance, privateFinance, document, sample('conhecimento', 'Comunicado', { detail: 'Aviso publicado' }),
        sample('comercial', 'Oportunidade', { number: '1250' }), sample('contratos', 'Aditivo', { number: '900' }),
        sample('compras', 'Cotação', { number: '44,90' }), sample('rh-dp', 'Benefício'),
        sample('relatorios.metas', 'Conclusão de tarefas', { number: '80' }),
        sample('projetos.medicoes', 'Entrega', { projectId: 'test-horizonte', number: '2', reference: 'UST' }),
        sample('projetos.custos', 'Material', { projectId: 'test-horizonte', number: '15,90' }),
        sample('projetos.faturamento', 'Previsão', { projectId: 'test-horizonte', number: '250' }),
      ]
      await send('records', finance, 'POST', person, 403)
      for (const record of books) await send('records', record)
      const workspace = await read(admin)
      for (const record of books) assert(workspace.workRecords.some(item => item.title === record.title))
      const storedFinance = workspace.workRecords.find(item => item.title === finance.title)
      assert.equal(storedFinance.number, '120.50')
      assert.equal(storedFinance.scopeUnitId, 'test-ops')
      const scopedState = await read(person)
      assert(scopedState.workRecords.some(item => item.id === storedFinance.id))
      assert(!scopedState.workRecords.some(item => item.title === privateFinance.title || item.title === document.title))
      assert(scopedState.workRecords.some(item => item.book === 'conhecimento'))
      assert(!(await read(viewer)).workRecords.some(item => item.book === 'financeiro'))
      const storedDocument = workspace.workRecords.find(item => item.title === document.title)
      await send(`records/${storedDocument.id}`, { ...document, status: 'tracking' }, 'PUT')
      assert((await read(person)).workRecords.some(item => item.id === storedDocument.id && item.status === 'tracking'))
      await send(`records/${storedFinance.id}`, { ...finance, book: 'contratos', kind: 'Aditivo' }, 'PUT', admin, 404)

      const submitted = { title: `Solicitação ${unique}`, description: 'Solicitação fictícia com detalhes para análise.' }
      const restricted = { ...submitted, title: `Solicitação de outra unidade ${unique}` }
      await send('requests', submitted, 'POST', person)
      await send('requests', restricted)
      const requests = (await read(admin)).approvals
      const own = requests.find(item => item.title === submitted.title)
      const other = requests.find(item => item.title === restricted.title)
      assert(!(await read(person)).approvals.some(item => item.id === other.id))
      await send(`requests/${own.id}/decision`, { status: 'approved' }, 'PATCH', person, 403)
      await send(`requests/${other.id}/decision`, { status: 'approved' }, 'PATCH', person, 403)
      await send(`requests/${own.id}/decision`, { status: 'approved' }, 'PATCH')
      await send(`requests/${own.id}/decision`, { status: 'returned' }, 'PATCH', admin, 409)
      const reviewed = (await read(person)).approvals.find(item => item.id === own.id)
      assert.equal(reviewed.status, 'approved')
      await send('notifications/read', { seenThrough: reviewed.reviewedAt }, 'PUT', person)
      assert.equal((await read(await authenticate(request, account))).notificationsSeenAt, reviewed.reviewedAt)

      const unitCode = `IM-${unique}`
      const importedUnit = { destination: 'units', format: 'csv', unitType: 'department', parentId: 'hammer-company',
        rows: [{ code: unitCode, name: `Unidade ${unique}`, description: 'Importação CSV' },
          { code: unitCode.toLowerCase(), name: 'Duplicada', description: '' }, { code: '', name: 'Inválida', description: '' }] }
      await send('imports', importedUnit, 'POST', person, 403)
      assert.deepEqual(await send('imports', importedUnit, 'POST', admin, 200), { valid: 1, duplicate: 1, invalid: 1 })
      assert.deepEqual(await send('imports', importedUnit, 'POST', admin, 200), { valid: 0, duplicate: 2, invalid: 1 })
      const serviceCode = `SERVICE-${unique}`
      const service = { destination: 'services', format: 'json', rows: [{ code: serviceCode, name: 'Serviço importado', description: 'Catálogo' }] }
      assert.deepEqual(await send('imports', service, 'POST', admin, 200), { valid: 1, duplicate: 0, invalid: 0 })
      const persisted = await read(admin)
      assert.equal(persisted.org.filter(unit => unit.code === unitCode).length, 1)
      assert(persisted.serviceCatalog.some(item => item.code === serviceCode))
      assert(persisted.importHistory.some(item => item.summary.valid === 1 && item.summary.duplicate === 1 && item.summary.invalid === 1))
      await send('settings', persisted.settings, 'PUT', admin, 404)
      assert(persisted.workRecords.some(item => item.id === storedFinance.id))
      assert(persisted.activity.some(event => event.category === 'imports'))
      assert(persisted.activity.some(event => event.category === 'approvals' && event.title === 'Solicitação aprovada'))
    })

    await t.test('opera projetos e administra acessos no navegador em desktop e mobile', async () => {
      process.env.HAMMER_PROXY_URL = api.url
      const vite = await viteServer({ server: { host: '127.0.0.1', port: await freePort(), strictPort: true } })
      let browser
      try {
        await vite.listen()
        browser = await chromium.launch({ channel: process.env.HAMMER_BROWSER_CHANNEL || undefined })
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
        const url = vite.resolvedUrls.local[0]
        const projectName = `Projeto navegador ${randomUUID().slice(0, 6)}`
        const taskTitle = 'Revisão da entrega fictícia'
        const visible = locator => locator.waitFor({ state: 'visible', timeout: 10000 })
        async function signIn(role) {
          const account = credentials(role)
          await page.getByLabel('E-mail').fill(account.email)
          await page.getByLabel('Senha').fill(account.password)
          await page.getByRole('button', { name: 'Entrar', exact: true }).click()
        }
        await page.goto(url)
        await signIn('admin')
        await visible(page.getByRole('heading', { name: 'Visão geral', exact: true }))
        await page.goto(`${url}#/setores/financeiro?operacao=todos-os-lancamentos`)
        const moneyForm = page.getByRole('dialog')
        // O Financeiro usa títulos com parcelas (migração 009) em vez do cadastro genérico.
        const financeTitle = `Conferência financeira ${randomUUID().slice(0, 6)}`
        await page.getByRole('button', { name: 'Novo título' }).click()
        await moneyForm.getByLabel('Contraparte').fill(financeTitle)
        const category = moneyForm.getByRole('combobox', { name: 'Categoria', exact: true })
        await category.click()
        await visible(moneyForm.getByRole('listbox'))
        await category.press('Escape')
        await moneyForm.getByRole('listbox').waitFor({ state: 'hidden' })
        await visible(moneyForm)
        await chooseOption(page, category, '2.01 · Fornecedores e serviços')
        await moneyForm.getByLabel('Valor total (R$)').fill('52,15')
        await moneyForm.getByRole('button', { name: 'Cadastrar título' }).click()
        await visible(page.getByRole('region', { name: 'Títulos' }).getByText(financeTitle, { exact: true }))
        await page.goto(`${url}#/modulos/importacoes`)
        await chooseOption(page, page.getByRole('combobox', { name: 'Destino', exact: true }), 'Catálogo de serviços')
        const catalogName = `Serviço navegador ${randomUUID().slice(0, 6)}`
        await page.getByLabel('Abrir CSV ou JSON').setInputFiles({
          name: 'catalogo.csv', mimeType: 'text/csv', buffer: Buffer.from(`codigo;nome;descricao\nCAT-${randomUUID()};${catalogName};Teste`),
        })
        await chooseOption(page, page.getByRole('combobox', { name: 'Código (obrigatório)', exact: true }), 'codigo')
        await chooseOption(page, page.getByRole('combobox', { name: 'Nome (obrigatório)', exact: true }), 'nome')
        await chooseOption(page, page.getByRole('combobox', { name: 'Descrição (opcional)', exact: true }), 'descricao')
        await page.getByRole('button', { name: 'Gerar prévia' }).click()
        await page.getByRole('button', { name: 'Confirmar importação' }).click()
        await visible(page.getByRole('status').filter({ hasText: 'Importação concluída.' }))
        await visible(page.getByRole('region', { name: 'Catálogo de serviços' }).getByText(catalogName, { exact: true }))
        await page.goto(`${url}#/`)
        const metric = page.getByRole('link', { name: /Tarefas de projetos concluídas/ })
        const [done, total] = (await metric.getByText(/^\d+ de \d+$/).innerText()).split(' de ').map(Number)
        await page.goto(`${url}#/modulos/projetos`)
        await page.getByRole('button', { name: 'Novo projeto' }).click()
        const form = page.getByRole('dialog')
        await form.getByLabel('Nome do projeto').fill(projectName)
        await form.getByLabel('Código', { exact: true }).fill(`UI-${randomUUID().slice(0, 8)}`)
        await chooseOption(page, form.getByRole('combobox', { name: 'Unidade superior' }), 'Equipe Atlas · Equipe')
        await form.getByRole('button', { name: 'Cadastrar projeto' }).click()
        await page.getByRole('link', { name: projectName, exact: true }).click()
        const projectUrl = page.url()
        await page.getByRole('button', { name: 'Nova tarefa' }).click()
        await form.getByLabel('Título da tarefa').fill(taskTitle)
        await chooseOption(page, form.getByRole('combobox', { name: 'Responsável pela tarefa' }), 'Nina Costa')
        await form.getByRole('button', { name: 'Criar tarefa' }).click()
        await chooseOption(page, page.getByRole('combobox', { name: `Situação de ${taskTitle}` }), 'Concluída')
        const completed = page.getByRole('region', { name: 'Concluídas', exact: true }).getByText(taskTitle, { exact: true })
        await visible(completed)
        const hoursPanel = page.getByRole('region', { name: 'Apontamentos de horas', exact: true })
        await hoursPanel.getByRole('button', { name: 'Lançar horas' }).click()
        await form.getByLabel('Título').fill('Acompanhamento do projeto')
        await enterDate(page, form.getByRole('button', { name: 'Data do apontamento' }), '12/01/2030')
        await form.getByLabel('Horas', { exact: true }).fill('2,25')
        await form.getByRole('button', { name: 'Registrar horas' }).click()
        await visible(hoursPanel.getByRole('heading', { name: 'Acompanhamento do projeto' }))
        await visible(hoursPanel.getByLabel('Total de horas', { exact: true }).getByText('2,25 h'))
        await hoursPanel.getByRole('button', { name: 'Editar Acompanhamento do projeto' }).click()
        await form.getByLabel('Horas', { exact: true }).fill('2,50')
        await form.getByRole('button', { name: 'Salvar alterações' }).click()
        await visible(hoursPanel.getByLabel('Total de horas', { exact: true }).getByText('2,5 h'))
        await enterDate(page, hoursPanel.getByRole('button', { name: 'Apontamentos a partir de' }), '13/01/2030')
        await visible(hoursPanel.getByRole('heading', { name: 'Nenhum apontamento encontrado' }))
        await enterDate(page, hoursPanel.getByRole('button', { name: 'Apontamentos a partir de' }), '')
        await visible(hoursPanel.getByLabel('Total de horas', { exact: true }).getByText('2,5 h'))
        await page.goto(`${url}#/`)
        await visible(metric.getByText(`${done + 1} de ${total + 1}`, { exact: true }))
        await page.getByRole('button', { name: 'Sair', exact: true }).click()
        await signIn('viewer')
        await visible(page.getByRole('heading', { name: 'Visão geral', exact: true }))
        await page.goto(projectUrl)
        await visible(completed)
        assert.equal(await hoursPanel.count(), 0)
        assert.equal(await page.getByRole('button', { name: 'Nova tarefa' }).count(), 0)
        await page.goto(`${url}#/modulos/projetos?projeto=test-project-admin`)
        await visible(page.getByRole('heading', { name: 'Projeto indisponível' }))

        const adminPage = await browser.newPage({ viewport: { width: 390, height: 844 } })
        await adminPage.goto(`${url}#/usuarios`)
        await adminPage.getByLabel('E-mail').fill(adminEmail)
        await adminPage.getByLabel('Senha').fill(adminPassword)
        await adminPage.getByRole('button', { name: 'Entrar', exact: true }).click()
        await visible(adminPage.getByRole('heading', { name: 'Usuários', exact: true }))
        assert(await adminPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        for (const oldPath of ['/organizacao', '/configuracoes', '/configuracoes?operacao=disponibilidade',
          '/configuracoes/preferencias-gerais', '/configuracoes/areas-e-operacoes', '/configuracoes/estrutura-organizacional']) {
          await adminPage.goto(url + '#' + oldPath)
          await visible(adminPage.getByRole('heading', { name: 'Empresa', exact: true }))
          await adminPage.waitForURL(url + '#/configuracoes?operacao=empresa')
        }
        await adminPage.goto(url + '#/usuarios')
        await adminPage.getByRole('button', { name: 'Abrir menu' }).click()
        await adminPage.getByRole('navigation', { name: 'Navegação principal' }).getByRole('button', { name: 'Configurações' }).click()
        await visible(adminPage.getByRole('heading', { name: 'Empresa', exact: true }))
        await adminPage.goto(`${url}#/perfis`)
        await adminPage.getByRole('button', { name: 'Duplicar Consulta da unidade', exact: true }).click()
        const profileForm = adminPage.getByRole('main')
        const copiedProfile = `Consulta navegador ${randomUUID().slice(0, 6)}`
        await profileForm.getByLabel('Nome do perfil').fill(copiedProfile)
        await profileForm.getByRole('button', { name: 'Criar cópia' }).click()
        await visible(adminPage.getByText(copiedProfile, { exact: true }))
        await adminPage.goto(`${url}#/usuarios`)
        await adminPage.getByRole('button', { name: 'Novo usuário' }).click()
        const accountForm = adminPage.getByRole('dialog')
        const accountName = `Pessoa navegador ${randomUUID().slice(0, 6)}`
        const email = `${randomUUID()}@teste.hammer.example`
        const password = randomUUID()
        await accountForm.getByLabel('Nome', { exact: true }).fill(accountName)
        await accountForm.getByLabel('E-mail').fill(email)
        await accountForm.getByLabel('Senha inicial').fill(password)
        await chooseOption(adminPage, accountForm.getByRole('combobox', { name: 'Unidade vinculada' }), 'Operações')
        await accountForm.getByRole('checkbox', { name: copiedProfile }).check()
        await accountForm.getByRole('button', { name: 'Cadastrar usuário' }).click()
        await visible(adminPage.getByText('Usuário cadastrado.', { exact: true }))
        const linkedPage = await browser.newPage()
        await linkedPage.goto(`${url}#/modulos/projetos`)
        await linkedPage.getByLabel('E-mail').fill(email)
        await linkedPage.getByLabel('Senha').fill(password)
        await linkedPage.getByRole('button', { name: 'Entrar', exact: true }).click()
        await visible(linkedPage.getByRole('link', { name: 'Projeto Horizonte', exact: true }))
        assert.equal(await linkedPage.getByRole('link', { name: 'Projeto interno da Administração', exact: true }).count(), 0)
        await adminPage.getByRole('button', { name: `Desativar ${accountName}` }).click()
        await accountForm.getByRole('button', { name: 'Desativar usuário' }).click()
        await visible(adminPage.getByText('Usuário desativado.', { exact: true }))
        await linkedPage.bringToFront()
        await linkedPage.getByText('Sua sessão expirou. Entre novamente para continuar.', { exact: true }).waitFor({ timeout: 18000 })
      } finally {
        await browser?.close()
        await vite.close()
      }
    })

    await t.test('valida login corporativo, vínculo explícito e transição sem senha local', async () => {
      const appPort = await freePort()
      const appOrigin = `http://127.0.0.1:${appPort}`
      const provider = await testIdentityProvider(appOrigin)
      const corporate = {
        HAMMER_AUTH_MODE: 'hybrid', HAMMER_OIDC_ALLOW_LOOPBACK_HTTP: '1',
        HAMMER_OIDC_ISSUER: provider.issuer, HAMMER_PUBLIC_ORIGIN: appOrigin,
        HAMMER_OIDC_CLIENT_ID: provider.clientId, HAMMER_OIDC_CLIENT_SECRET: provider.secret,
        HAMMER_OIDC_CLIENT_AUTH: 'client_secret_basic',
      }
      const modeOidc = { ...corporate, HAMMER_AUTH_MODE: 'oidc' }
      let ssoApi
      let vite
      let browser
      try {
        await assert.rejects(startApi(modeOidc), /Confirme o login corporativo/)
        ssoApi = await startApi(corporate)
        process.env.HAMMER_PROXY_URL = ssoApi.url
        vite = await viteServer({ server: { host: '127.0.0.1', port: appPort, strictPort: true } })
        await vite.listen()
        const request = http(ssoApi.url)
        const localCookie = await authenticate(request, 'admin')
        const requestWithAdmin = async (path, body, method = 'POST', expected = 204) => {
          const response = await request(path, { cookie: localCookie, method, body })
          assert.equal(response.status, expected, `${method} ${path}: ${await response.text()}`)
        }
        const workspace = async () => (await (await request('workspace', { cookie: localCookie })).json()).state
        const accountEmail = `corporativo-${randomUUID().slice(0, 8)}@hammer.example`
        const subject = `viewer-${randomUUID()}`
        assert.deepEqual(await (await request('auth/options')).json(), { password: true, issuer: provider.issuer })
        await requestWithAdmin('directory/users/hammer-initial-admin', {
          ...(await workspace()).users.find(user => user.id === 'hammer-initial-admin'), identitySubject: 'sem-primeiro-login',
        }, 'PUT', 409)

        browser = await chromium.launch({ channel: process.env.HAMMER_BROWSER_CHANNEL || undefined })
        const admin = await browser.newPage({ viewport: { width: 390, height: 844 } })
        await admin.goto(`${appOrigin}/#/usuarios`)
        await admin.getByLabel('E-mail').fill(adminEmail)
        await admin.getByLabel('Senha').fill(adminPassword)
        await admin.getByRole('button', { name: 'Entrar', exact: true }).click()
        await admin.getByRole('button', { name: 'Novo usuário' }).click()
        const form = admin.getByRole('dialog')
        await form.getByLabel('Nome', { exact: true }).fill('Consulta corporativa')
        await form.getByLabel('E-mail').fill(accountEmail)
        await chooseOption(admin, form.getByRole('combobox', { name: 'Forma de entrada' }), 'Conta corporativa')
        await form.getByLabel('Identificador da conta no provedor', { exact: false }).fill(subject)
        assert.equal(await form.getByLabel('Senha inicial').count(), 0)
        await chooseOption(admin, form.getByRole('combobox', { name: 'Unidade vinculada' }), 'Operações')
        await form.getByRole('checkbox', { name: 'Consulta da unidade' }).check()
        await form.getByRole('button', { name: 'Cadastrar usuário' }).click()
        await admin.getByText('Usuário cadastrado.', { exact: true }).waitFor({ timeout: 10000 })
        const linked = (await workspace()).users.find(user => user.email === accountEmail)
        assert.deepEqual(linked.identity, { issuer: provider.issuer, subject, confirmed: false })
        await requestWithAdmin('directory/users', {
          name: 'Identidade duplicada', email: `duplicada-${accountEmail}`, identitySubject: subject,
          organizationId: 'test-ops', profileIds: ['viewer'],
        }, 'POST', 409)

        const member = await browser.newPage()
        await member.goto(appOrigin)
        const corporateButton = member.getByRole('button', { name: 'Entrar com conta corporativa' })
        provider.select({ sub: 'usuario-sem-vinculo', email: accountEmail })
        const callbackResponse = member.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/corporate/callback')
        await corporateButton.click()
        assert.equal(new URL((await callbackResponse).headers().location).searchParams.get('signin'), 'denied')
        await member.getByText('O login corporativo não foi concluído.', { exact: false }).waitFor({ timeout: 10000 })
        assert.equal(new URL(member.url()).search, '')
        provider.select({ sub: subject, email: 'email-alterado@hammer.example' })
        const validCallback = member.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/corporate/callback')
        await corporateButton.click()
        assert.equal(new URL((await validCallback).headers().location).searchParams.get('signin'), null)
        await member.getByRole('heading', { name: 'Visão geral', exact: true }).waitFor({ timeout: 10000 })
        const memberState = await (await member.request.get(`${appOrigin}/api/workspace`)).json()
        assert.equal(memberState.userId, linked.id)
        assert(memberState.state.projectPlans.some(plan => plan.projectId === 'test-horizonte'))
        assert(!memberState.state.projectPlans.some(plan => plan.projectId === 'test-project-admin'))
        assert(memberState.state.users.every(user => !('identity' in user)))
        assert.equal((await workspace()).users.find(user => user.id === linked.id).identity.confirmed, true)

        async function openFlow(api, selected) {
          provider.select(selected)
          const initial = await fetch(`${api.url}/api/auth/corporate/start`, { redirect: 'manual' })
          assert.equal(initial.status, 302)
          const cookie = initial.headers.get('set-cookie')
          assert.match(cookie, /HttpOnly/i)
          assert.match(cookie, /SameSite=Lax/i)
          const login = await fetch(initial.headers.get('location'), { redirect: 'manual' })
          assert.equal(login.status, 302)
          const target = new URL(login.headers.get('location'))
          return { url: new URL(`${target.pathname}${target.search}`, api.url), cookie: cookie.split(';')[0] }
        }
        const finish = ({ url, cookie }) => fetch(url, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} })
        const result = async flow => {
          const response = await finish(flow)
          assert.equal(response.status, 302)
          assert.equal(new URL(response.headers.get('location')).origin, appOrigin)
          return { issue: new URL(response.headers.get('location')).searchParams.get('signin'),
            cookies: response.headers.getSetCookie(), safeHeaders: response.headers.get('referrer-policy') === 'no-referrer' }
        }
        const bound = await openFlow(ssoApi, { sub: subject })
        assert.equal((await result({ url: bound.url })).issue, 'denied')
        const succeeded = await result(bound)
        assert.equal(succeeded.issue, null)
        assert(succeeded.safeHeaders)
        assert(succeeded.cookies.some(cookie => cookie.startsWith('hammer_one=')))
        const repeated = await result(bound)
        assert.equal(repeated.issue, 'denied')
        assert(repeated.cookies.every(cookie => !cookie.startsWith('hammer_one=')))
        const unexpected = await openFlow(ssoApi, { sub: subject })
        unexpected.url.searchParams.set('state', 'unexpected')
        assert.equal((await result(unexpected)).issue, 'denied')
        assert.equal((await result(await openFlow(ssoApi, { sub: subject, wrongNonce: true }))).issue, 'denied')
        await requestWithAdmin(`directory/users/${linked.id}/active`, { active: false }, 'PATCH')
        assert.equal((await member.request.get(`${appOrigin}/api/workspace`)).status(), 401)
        assert.equal((await result(await openFlow(ssoApi, { sub: subject }))).issue, 'denied')

        const adminSubject = `administrator-${randomUUID()}`
        const adminAccount = { name: 'Administração corporativa', email: `admin-${accountEmail}`, identitySubject: adminSubject,
          organizationId: 'hammer-admin-unit', profileIds: ['admin'] }
        await requestWithAdmin('directory/users', adminAccount)
        await assert.rejects(startApi(modeOidc), /Confirme o login corporativo/)
        const corporateAdmin = await result(await openFlow(ssoApi, { sub: adminSubject }))
        const corporateCookie = corporateAdmin.cookies.find(cookie => cookie.startsWith('hammer_one=')).split(';')[0]
        await ssoApi.stop()
        ssoApi = await startApi(modeOidc)
        const only = http(ssoApi.url)
        assert.deepEqual(await (await only('auth/options')).json(), { password: false, issuer: provider.issuer })
        assert.equal((await only('workspace', { cookie: localCookie })).status, 401)
        assert.equal((await only('auth/login', { method: 'POST', body: credentials('admin') })).status, 403)
        assert.equal((await only('workspace', { cookie: corporateCookie })).status, 200)
        const denied = await only('directory/users/hammer-initial-admin/active', { method: 'PATCH', body: { active: false }, cookie: localCookie })
        assert.equal(denied.status, 401)
      } finally {
        await browser?.close()
        await vite?.close()
        await ssoApi?.stop()
        await provider.close()
      }
    })
  } finally { await api.stop() }
})
