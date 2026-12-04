import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function enter(page: Page, persona: 'Administrador demo' | 'Consulta demo') {
  await page.goto('/')
  await page.getByRole('radio', { name: new RegExp(persona) }).check()
  await page.getByRole('button', { name: 'Entrar na demonstração' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible()
}

async function leave(page: Page) {
  const menu = page.getByRole('button', { name: 'Abrir menu' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('button', { name: 'Sair da demonstração' }).click()
  await expect(page.getByRole('heading', { name: 'Entre no Hammer One' })).toBeVisible()
}

test('projeto e tarefa atualizam o painel, persistem e ficam visíveis para consulta', async ({ page }) => {
  const projectTitle = 'Projeto Oficina Demo'
  const taskTitle = 'Revisar roteiro da demonstração'
  await enter(page, 'Administrador demo')

  const activeProjects = page.getByRole('link', { name: /Projetos ativos/ })
  const activeCount = activeProjects.getByText(/^\d+$/)
  const completedTasks = page.getByRole('link', { name: /Tarefas de projetos concluídas/ })
    .getByText(/^\d+ de \d+$/)
  await expect(activeCount).toBeVisible()
  await expect(completedTasks).toBeVisible()
  const initialProjects = Number(await activeCount.innerText())
  const [initialFinished, initialTasks] = (await completedTasks.innerText()).split(' de ').map(Number)

  await activeProjects.click()
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Projetos e Operações', exact: true })).toBeVisible()
  const existingProject = main.getByRole('link', { name: 'Projeto Horizonte', exact: true })
  await expect(existingProject).toBeVisible()
  await main.getByRole('button', { name: 'Novo projeto', exact: true }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Nome do projeto').fill(projectTitle)
  await form.getByLabel('Código', { exact: true }).fill('OFI-DEMO')
  await form.getByRole('combobox', { name: 'Unidade superior' }).selectOption('team-01')
  await form.getByRole('combobox', { name: 'Responsável pelo projeto' }).selectOption('lucas')
  await form.getByLabel('Data de início').fill('2030-04-03')
  await form.getByLabel('Data de entrega').fill('2030-04-26')
  await form.getByLabel('Descrição').fill('Projeto fictício da oficina de demonstração.')
  await form.getByRole('button', { name: 'Cadastrar projeto', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(existingProject).toBeVisible()

  const projectLink = main.getByRole('link', { name: projectTitle, exact: true })
  await projectLink.click()
  await expect(main.getByRole('heading', { name: projectTitle, exact: true })).toBeVisible()
  await expect(main.getByText('Equipe Atlas', { exact: true })).toBeVisible()
  await main.getByRole('button', { name: 'Nova tarefa', exact: true }).click()
  await form.getByLabel('Título da tarefa').fill(taskTitle)
  await form.getByRole('combobox', { name: 'Responsável pela tarefa' }).selectOption('nina')
  await form.getByLabel('Prazo', { exact: true }).fill('2030-04-19')
  await form.getByLabel('Descrição').fill('Conferir os passos fictícios da oficina.')
  await form.getByRole('button', { name: 'Criar tarefa', exact: true }).click()
  await expect(form).toHaveCount(0)

  const todo = main.getByRole('region', { name: 'A fazer', exact: true })
  const inProgress = main.getByRole('region', { name: 'Em andamento', exact: true })
  const done = main.getByRole('region', { name: 'Concluídas', exact: true })
  const task = { name: `Situação de ${taskTitle}`, exact: true }
  await expect(todo.getByText('Nina Costa', { exact: true })).toBeVisible()
  await todo.getByRole('combobox', task).selectOption('inProgress')
  await expect(inProgress.getByText(taskTitle, { exact: true })).toBeVisible()
  await inProgress.getByRole('combobox', task).selectOption('done')
  await expect(done.getByText(taskTitle, { exact: true })).toBeVisible()

  const detailUrl = page.url()
  await page.reload()
  await expect(main.getByRole('heading', { name: projectTitle, exact: true })).toBeVisible()
  await expect(done.getByText(taskTitle, { exact: true })).toBeVisible()
  await expect(done.getByRole('combobox', task)).toHaveValue('done')

  await page.goto('/#/')
  await expect(activeCount).toHaveText(String(initialProjects + 1))
  await expect(completedTasks).toHaveText(`${initialFinished + 1} de ${initialTasks + 1}`)

  await leave(page)
  await enter(page, 'Consulta demo')
  await page.goto('/#/modulos/projetos')
  await expect(projectLink).toBeVisible()
  await expect(main.getByRole('button', { name: 'Novo projeto', exact: true })).toHaveCount(0)
  await projectLink.click()
  await expect(page).toHaveURL(detailUrl)
  await expect(done.getByText(taskTitle, { exact: true })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Editar projeto', exact: true })).toHaveCount(0)
  await expect(main.getByRole('button', { name: 'Nova tarefa', exact: true })).toHaveCount(0)
  await expect(main.getByRole('button', { name: `Editar tarefa ${taskTitle}`, exact: true })).toHaveCount(0)
  await expect(main.getByRole('combobox', task)).toHaveCount(0)
})
