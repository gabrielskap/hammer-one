import { describe, expect, it } from 'vitest'
import { daysToExpiry, renderTemplate, stageChangeSchema, templateInputSchema, templateVariables, validCnpj } from './contracts'

describe('modelos de contrato', () => {
  const body = 'Contrato entre a Hammer e {{contratante}}, no valor de {{ valor }}. Foro de {{cidade}}. Assina {{contratante}}.'

  it('extrai as variáveis sem repetição e preenche o texto', () => {
    expect(templateVariables(body)).toEqual(['contratante', 'valor', 'cidade'])
    expect(renderTemplate(body, { contratante: 'Cliente X', valor: 'R$ 10.000,00', cidade: 'Porto Alegre' }))
      .toBe('Contrato entre a Hammer e Cliente X, no valor de R$ 10.000,00. Foro de Porto Alegre. Assina Cliente X.')
    expect(() => renderTemplate(body, { contratante: 'Cliente X', valor: ' ' })).toThrow(/valor, cidade/)
  })

  it('recusa variáveis fora do formato', () => {
    expect(templateInputSchema.safeParse({ name: 'Modelo', kind: 'service', body: 'Texto com {{Contratante}} e mais texto.' }).success).toBe(false)
    expect(templateInputSchema.safeParse({ name: 'Modelo', kind: 'service', body: 'Texto com {{contratante}} e mais texto.' }).success).toBe(true)
  })

  it('calcula dias até o fim da vigência', () => {
    expect(daysToExpiry('2026-12-31', '2026-12-01')).toBe(30)
    expect(daysToExpiry('2026-11-30', '2026-12-01')).toBe(-1)
    expect(daysToExpiry('', '2026-12-01')).toBeUndefined()
  })
})

describe('CRM', () => {
  it('valida CNPJ e exige motivo de perda', () => {
    expect(validCnpj('11.222.333/0001-81')).toBe(true)
    expect(validCnpj('11.222.333/0001-82')).toBe(false)
    expect(validCnpj('00000000000000')).toBe(false)
    expect(stageChangeSchema.safeParse({ stage: 'lost' }).success).toBe(false)
    expect(stageChangeSchema.safeParse({ stage: 'lost', lostReason: 'Preço' }).success).toBe(true)
  })
})
