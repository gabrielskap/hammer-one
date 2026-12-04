import { expect, it, vi } from 'vitest'
import { createHttpDemoApi } from './http-demo'
import { seed } from './fixtures'

it('valida as respostas e envia comandos de demonstração pelo transporte configurado', async () => {
  const transport = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(seed))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  const api = createHttpDemoApi('https://example.test/demo/', transport)
  expect((await api.getState()).version).toBe(4)
  await api.saveWorkRecord('lucas', seed.workRecords[0])
  expect(transport).toHaveBeenNthCalledWith(2, 'https://example.test/demo/commands/saveWorkRecord', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ args: ['lucas', seed.workRecords[0]] }),
  }))
})

it('distingue sessão expirada, dados inválidos e falha de comunicação', async () => {
  const expired = vi.fn()
  const transport = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ finance: 'inválido' }))
    .mockRejectedValueOnce(new TypeError('Network error'))
  const api = createHttpDemoApi('/demo', transport, expired)
  await expect(api.getState()).rejects.toMatchObject({ kind: 'session' })
  expect(expired).toHaveBeenCalledOnce()
  await expect(api.getDashboard()).rejects.toMatchObject({ kind: 'response' })
  await expect(api.getState()).rejects.toMatchObject({ kind: 'connection' })
})
