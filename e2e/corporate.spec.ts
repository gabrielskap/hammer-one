import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function enter(page: Page, persona = 'Administrador demo') {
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

async function search(page: Page, text: string) {
  await page.getByRole('button', { name: 'Buscar no workspace' }).click()
  const dialog = page.getByRole('dialog', { name: 'Buscar no workspace' })
  await dialog.getByRole('searchbox').fill(text)
  return dialog
}

test('busca abre o registro exato e respeita as permissões da conta', async ({ page }) => {
  await enter(page)
  let dialog = await search(page, 'marina@hammer.example')
  await dialog.getByRole('link', { name: /Marina Ribeiro/ }).click()
  await expect(page).toHaveURL(/registro=marina/)
  await expect(page.getByRole('row', { name: /Marina Ribeiro/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /André Santos/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ver todos os registros' }).click()
  await expect(page.getByRole('row', { name: /André Santos/ })).toBeVisible()

  dialog = await search(page, 'equipe atlas')
  await dialog.getByRole('link', { name: /Equipe Atlas.*Equipe · ATLAS/ }).click()
  await expect(page.getByRole('row', { name: /Equipe Atlas.*ATLAS/ })).toBeVisible()

  await leave(page)
  await enter(page, 'Consulta demo')
  dialog = await search(page, 'marina@hammer.example')
  await expect(dialog.getByText('Nenhum resultado encontrado.')).toBeVisible()
})

test('solicitação percorre envio, análise e notificação do solicitante', async ({ page }) => {
  const title = 'Revisar guia demonstrativo'
  await enter(page, 'Consulta demo')
  await page.goto('/#/modulos/solicitacoes')
  await page.getByRole('button', { name: 'Nova solicitação' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Título').fill(title)
  await dialog.getByLabel('Descrição').fill('Conferir a lista fictícia de atividades da demonstração.')
  await dialog.getByRole('button', { name: 'Enviar solicitação' }).click()
  await expect(page.getByText('Solicitação enviada.', { exact: true })).toBeVisible()
  await expect(page.getByRole('row', { name: new RegExp(`${title}.*Pendente`) })).toBeVisible()

  await leave(page)
  await enter(page)
  await page.goto('/#/aprovacoes')
  await page.getByRole('row', { name: new RegExp(title) }).getByRole('button', { name: 'Analisar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Aprovar', exact: true }).click()
  await expect(page.getByText('Solicitação aprovada na demonstração.', { exact: true })).toBeVisible()

  await leave(page)
  await enter(page, 'Consulta demo')
  await page.getByRole('button', { name: 'Notificações não lidas' }).click()
  await page.getByRole('link', { name: new RegExp(`Sua solicitação foi aprovada.*${title}`) }).click()
  await expect(page).toHaveURL(/modulos\/solicitacoes\?registro=/)
  await expect(page.getByRole('row', { name: new RegExp(`${title}.*Aprovada`) })).toBeVisible()
})

test('simulação de importação gera prévia e preserva o histórico após recarregar', async ({ page }) => {
  await enter(page)
  await page.goto('/#/modulos/importacoes')
  await page.getByRole('radio', { name: /Unidades fictícias/ }).check()
  await page.getByRole('button', { name: 'Gerar prévia' }).click()
  await expect(page.getByRole('heading', { name: 'Prévia da simulação' })).toBeVisible()
  await page.getByRole('button', { name: 'Registrar simulação' }).click()
  await expect(page.getByRole('heading', { name: 'Histórico de simulações' })).toBeVisible()
  await expect(page.getByText('Simulação registrada no histórico local.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('row', { name: /Unidades fictícias.*Lucas Almeida/i })).toBeVisible()
})

test('relatório exporta apenas o recorte visível', async ({ page }) => {
  await enter(page)
  await page.goto('/#/modulos/relatorios')
  await page.getByRole('button', { name: 'Usuários', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Buscar registros' }).fill('marina')
  await expect(page.getByRole('row', { name: /Marina Ribeiro/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /Lucas Almeida/ })).toHaveCount(0)
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar CSV' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('hammer-one-demo-usuarios.csv')
  const report = await readFile(await download.path(), 'utf8')
  expect(report).toContain('Marina Ribeiro')
  expect(report).not.toContain('Lucas Almeida')
})
