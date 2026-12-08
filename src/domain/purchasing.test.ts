import { describe, expect, it } from 'vitest'
import { quoteBlock } from './purchasing'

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
