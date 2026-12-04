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

const adminEmail = 'admin@piloto.hammer.example'
const viewerEmail = 'consulta@piloto.hammer.example'
const postgres = process.env.HAMMER_PILOT_TEST_DATABASE_URL
const adminPassword = process.env.HAMMER_PILOT_ADMIN_PASSWORD
const viewerPassword = process.env.HAMMER_PILOT_VIEWER_PASSWORD
const run = promisify(execFile)

if (!postgres || !adminPassword || !viewerPassword) {
  throw new Error('Configure o banco descartável HAMMER_PILOT_TEST_DATABASE_URL e as duas senhas fictícias do piloto.')
}

const environment = { ...process.env, HAMMER_DATABASE_URL: postgres, HAMMER_PILOT_COOKIE_SECURE: '0' }
const built = 'server/dist/server/src'
const credentials = (role) => role === 'admin'
  ? { email: adminEmail, password: adminPassword } : { email: viewerEmail, password: viewerPassword }

async function freePort() {
  const socket = serverSocket()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  return port
}

async function startApi() {
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, [`${built}/main.js`], {
    env: { ...environment, HAMMER_PILOT_PORT: String(port) }, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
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
      const response = await fetch(`${url}/api/pilot/workspace`)
      if (response.status === 401) return { url, stop }
    } catch { /* aguarda o processo aceitar conexões */ }
    await delay(100)
  }
  await stop()
  throw new Error('A API não ficou disponível para o teste.')
}

function http(origin) {
  return (path, { method = 'GET', cookie, body } = {}) => fetch(`${origin}/api/pilot/${path}`, {
    method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function authenticate(request, role) {
  const response = await request('auth/login', { method: 'POST', body: credentials(role) })
  assert.equal(response.status, 204)
  const header = response.headers.get('set-cookie')
  assert.match(header, /HttpOnly/i)
  assert.match(header, /SameSite=Strict/i)
  return header.split(';')[0]
}

test('piloto completo com PostgreSQL, API e navegador', { timeout: 120000 }, async t => {
  await run(process.execPath, [`${built}/migrate.js`], { env: environment })
  await run(process.execPath, [`${built}/migrate.js`], { env: environment })
  await run(process.execPath, [`${built}/seed.js`], { env: environment })

  let api = await startApi()
  try {
    await t.test('valida autenticação, escopo, autoria e persistência após reiniciar a API', async () => {
      const request = http(api.url)
      const project = {
        name: 'Projeto de integração', code: `CI-${randomUUID().slice(0, 8)}`, parentId: 'pilot-team', ownerId: 'pilot-viewer',
        startsOn: '2030-01-01', dueOn: '2030-01-20', description: 'Projeto fictício de teste.',
      }
      assert.equal((await request('workspace')).status, 401)
      assert.equal((await request('auth/login', { method: 'POST', body: { email: adminEmail, password: viewerPassword } })).status, 401)
      const viewerCookie = await authenticate(request, 'viewer')
      const adminCookie = await authenticate(request, 'admin')
      const view = await (await request('workspace', { cookie: viewerCookie })).json()
      assert.equal(view.userId, 'pilot-viewer')
      assert(view.state.org.some(unit => unit.id === 'pilot-horizonte'))
      assert(!view.state.org.some(unit => unit.id === 'pilot-project-admin'))
      assert(!view.state.projectTasks.some(task => task.id === 'pilot-task-private'))
      assert(!view.state.users.some(user => 'password_hash' in user))
      assert.equal((await request('projects', { method: 'POST', cookie: viewerCookie, body: { ...project, actor: 'pilot-admin' } })).status, 403)
      assert.equal((await request('projects', { method: 'POST', cookie: adminCookie, body: { ...project, dueOn: '2029-12-31' } })).status, 400)
      assert.equal((await request('projects', { method: 'POST', cookie: adminCookie, body: project })).status, 204)
      assert.equal((await request('projects', { method: 'POST', cookie: adminCookie, body: project })).status, 409)
      const created = await (await request('workspace', { cookie: adminCookie })).json()
      const id = created.state.org.find(unit => unit.code === project.code).id
      const task = { title: 'Validar o cronograma', description: '', assigneeId: 'pilot-viewer', dueOn: '2030-01-10', status: 'todo' }
      assert.equal((await request(`projects/${id}/tasks`, { method: 'POST', cookie: adminCookie, body: task })).status, 204)
      const assigned = await (await request('workspace', { cookie: adminCookie })).json()
      const taskId = assigned.state.projectTasks.find(item => item.projectId === id).id
      const movePath = `projects/${id}/tasks/${taskId}/status`
      assert.equal((await request(movePath, { method: 'PATCH', cookie: viewerCookie, body: { status: 'done' } })).status, 403)
      assert.equal((await request(`projects/pilot-horizonte/tasks/${taskId}/status`, { method: 'PATCH', cookie: adminCookie, body: { status: 'done' } })).status, 404)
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
    })

    await t.test('conclui uma tarefa no frontend e lê os dados com a conta de consulta', async () => {
      process.env.VITE_HAMMER_PILOT = '1'
      process.env.HAMMER_PILOT_PROXY_URL = api.url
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
          await page.getByRole('button', { name: 'Entrar no piloto' }).click()
        }
        await page.goto(url)
        await signIn('admin')
        await visible(page.getByRole('heading', { name: 'Visão geral', exact: true }))
        const metric = page.getByRole('link', { name: /Tarefas de projetos concluídas/ })
        const [done, total] = (await metric.getByText(/^\d+ de \d+$/).innerText()).split(' de ').map(Number)
        await page.goto(`${url}#/modulos/projetos`)
        await page.getByRole('button', { name: 'Novo projeto' }).click()
        const form = page.getByRole('dialog')
        await form.getByLabel('Nome do projeto').fill(projectName)
        await form.getByLabel('Código', { exact: true }).fill(`UI-${randomUUID().slice(0, 8)}`)
        await form.getByRole('combobox', { name: 'Unidade superior' }).selectOption('pilot-team')
        await form.getByRole('button', { name: 'Cadastrar projeto' }).click()
        await page.getByRole('link', { name: projectName, exact: true }).click()
        const projectUrl = page.url()
        await page.getByRole('button', { name: 'Nova tarefa' }).click()
        await form.getByLabel('Título da tarefa').fill(taskTitle)
        await form.getByRole('combobox', { name: 'Responsável pela tarefa' }).selectOption('pilot-viewer')
        await form.getByRole('button', { name: 'Criar tarefa' }).click()
        await page.getByRole('combobox', { name: `Situação de ${taskTitle}` }).selectOption('done')
        const completed = page.getByRole('region', { name: 'Concluídas', exact: true }).getByText(taskTitle, { exact: true })
        await visible(completed)
        await page.goto(`${url}#/`)
        await visible(metric.getByText(`${done + 1} de ${total + 1}`, { exact: true }))
        await page.getByRole('button', { name: 'Sair do piloto', exact: true }).click()
        await signIn('viewer')
        await visible(page.getByRole('heading', { name: 'Visão geral', exact: true }))
        await page.goto(projectUrl)
        await visible(completed)
        assert.equal(await page.getByRole('button', { name: 'Nova tarefa' }).count(), 0)
        await page.goto(`${url}#/modulos/projetos?projeto=pilot-project-admin`)
        await visible(page.getByRole('heading', { name: 'Projeto indisponível' }))
      } finally {
        await browser?.close()
        await vite.close()
      }
    })
  } finally { await api.stop() }
})
