import { describe, expect, it } from 'vitest'
import { quoteBlock, quoteInputSchema, supplierInputSchema } from './purchasing'

describe('catálogo de fornecedores', () => {
  it('normaliza o CNPJ para impedir duplicidade por formatação', () => {
    const input = { name: 'Loja A', cnpj: '12.abc.345/01de-35', category: 'Materiais', contact: 'Equipe comercial' }
    expect(supplierInputSchema.parse(input).cnpj).toBe('12ABC34501DE35')
    expect(supplierInputSchema.safeParse({ ...input, cnpj: '12.345' }).success).toBe(false)
  })

  it('aceita o vínculo pelo catálogo e mantém compatibilidade com clientes anteriores da API', () => {
    const quote = { amount: '1.200,50', deliveryDays: '7', notes: '' }
    const supplierId = 'd5b50602-cf48-4f53-b44e-56f03253b7e2'
    expect(quoteInputSchema.parse({ ...quote, supplierId })).toMatchObject({ supplierId, amount: '1200.50', deliveryDays: 7 })
    expect(quoteInputSchema.safeParse({ ...quote, supplier: 'Loja A' }).success).toBe(true)
    expect(quoteInputSchema.safeParse(quote).success).toBe(false)
  })
})

describe('cotações de compra', () => {
  const quote = (id: string, supplier: string, amount: string) => ({ id, supplier, amount })

  it('aceita uma cotação em compras pequenas e exige três fornecedores acima do limite', () => {
    expect(quoteBlock([quote('a', 'Loja A', '800.00')], 'a', '')).toBeUndefined()
    expect(quoteBlock([quote('a', 'Loja A', '1500.00'), quote('b', 'loja a ', '1600.00')], 'a', '')).toMatch(/3 cotações/)
    expect(quoteBlock([quote('a', 'A', '1500'), quote('b', 'B', '1600'), quote('c', 'C', '1700')], 'a', '')).toBeUndefined()
  })

  it('exige justificativa para não escolher a menor cotação', () => {
    const quotes = [quote('a', 'A', '1500'), quote('b', 'B', '1400'), quote('c', 'C', '1700')]
    expect(quoteBlock(quotes, 'a', '')).toMatch(/Justifique/)
    expect(quoteBlock(quotes, 'a', 'Prazo de entrega menor')).toBeUndefined()
    expect(quoteBlock(quotes, 'x', '')).toMatch(/Selecione/)
  })
})
