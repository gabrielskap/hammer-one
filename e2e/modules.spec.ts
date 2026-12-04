import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.describe.configure({ timeout: 45000 })

async function enter(page: Page, account = 'Administrador demo', heading = 'Visão geral') {
  await page.getByRole('radio', { name: new RegExp(account) }).check()
  await page.getByRole('button', { name: 'Entrar na demonstração' }).click()
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
}

async function leave(page: Page) {
  const menu = page.getByRole('button', { name: 'Abrir menu' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('button', { name: 'Sair da demonstração' }).click()
}

test('módulos operacionais e registros de projeto navegam e persistem um lançamento', async ({ page }) => {
  await page.goto('/')
  await enter(page)
  for (const [id, title] of [
    ['financeiro', 'Financeiro'], ['comercial', 'Comercial e CRM'], ['contratos', 'Contratos'],
    ['compras', 'Compras e Fornecedores'], ['rh-dp', 'RH e DP'],
  ]) {
    await page.goto(`/#/modulos/${id}`)
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Novo registro' })).toBeVisible()
  }

  await page.goto('/#/modulos/projetos?projeto=project-01')
  await expect(page.getByRole('heading', { name: 'Apontamentos de horas', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Novo registro' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Título').fill('Conferência de horas fictícias')
  await form.getByLabel('Horas', { exact: true }).fill('1,50')
  await form.getByRole('button', { name: 'Cadastrar registro' }).click()
  await expect(page.getByText('Registro salvo.', { exact: true })).toBeVisible()
  await page.reload()
  const registered = page.locator('article').filter({ hasText: 'Conferência de horas fictícias' })
  await expect(registered).toContainText('1,5 h')
  for (const label of ['Medições', 'Custos', 'Faturamento']) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible()
  }
  await page.goto('/#/modulos/relatorios')
  await expect(page.getByRole('heading', { name: 'Metas demonstrativas' })).toBeVisible()
  await expect(page.getByText('Atual 33% · Meta 75%', { exact: true })).toBeVisible()
})

test('publicação demo aparece no portal e o colaborador consulta documentos e agenda', async ({ page }) => {
  await page.goto('/')
  await enter(page)
  await page.goto('/#/modulos/conhecimento')
  await page.getByRole('button', { name: 'Novo registro' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Título').fill('Aviso da oficina fictícia')
  await form.getByRole('combobox', { name: 'Situação', exact: true }).selectOption('tracking')
  await form.getByLabel('Conteúdo').fill('A oficina de exemplo está disponível para consulta.')
  await form.getByRole('button', { name: 'Cadastrar registro' }).click()
  await expect(page.getByText('Registro salvo.', { exact: true })).toBeVisible()
  await leave(page)
  await enter(page, 'Consulta demo')
  await page.goto('/#/modulos/portal')
  await expect(page.getByRole('heading', { name: 'Portal do colaborador' })).toBeVisible()
  await expect(page.getByText('Aviso da oficina fictícia', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Ver calendário' }).click()
  await expect(page.getByRole('heading', { name: 'Tarefas e calendário', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await expect(page.getByRole('button', { name: 'Mês anterior' })).toBeVisible()
  await page.goto('/#/modulos/documentos')
  await expect(page.getByRole('heading', { name: 'Guia da demonstração', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Novo registro' })).toHaveCount(0)
})

test('arquivo CSV local passa por mapeamento e sessão expirada retorna à tela de origem', async ({ page }) => {
  await page.goto('/')
  await enter(page)
  await page.goto('/#/modulos/importacoes')
  await page.getByLabel('Abrir CSV ou JSON').setInputFiles({
    name: 'unidades-demo.csv', mimeType: 'text/csv', buffer: Buffer.from('COD;Nome\nHZT;Duplicado\nNOVA;Nova unidade\n'),
  })
  await expect(page.getByText(/Origem selecionada.*unidades-demo/)).toBeVisible()
  await page.getByRole('combobox', { name: 'Código (obrigatório)', exact: true }).selectOption('COD')
  await page.getByRole('combobox', { name: 'Nome (obrigatório)', exact: true }).selectOption('Nome')
  await page.getByRole('button', { name: 'Gerar prévia' }).click()
  await expect(page.getByRole('row', { name: /HZT.*Duplicada/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /NOVA.*Válida/ })).toBeVisible()

  await page.evaluate(() => sessionStorage.setItem('hammer-one:session', JSON.stringify({ id: 'lucas', expiresAt: Date.now() - 1 })))
  await page.reload()
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible()
  await enter(page, 'Administrador demo', 'Importações e Integrações')
})
