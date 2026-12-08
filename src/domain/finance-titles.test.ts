import { describe, expect, it } from 'vitest'
import { approvalBlock, financeTitleInputSchema, matchStatement, parseOfx, requiredApprovals, settleBlock, splitInstallments } from './finance-titles'

describe('títulos financeiros', () => {
  it('divide o total em parcelas mensais e ajusta o fim do mês', () => {
    expect(splitInstallments(100_00, 3, '2026-01-31')).toEqual([
      { number: 1, dueDate: '2026-01-31', cents: 33_33 },
      { number: 2, dueDate: '2026-02-28', cents: 33_33 },
      { number: 3, dueDate: '2026-03-31', cents: 33_34 },
    ])
  })

  it('lê valores em formato brasileiro', () => {
    const base = { kind: 'payable', counterparty: 'Fornecedor fictício', categoryId: 'c', unitId: 'u', documentRef: '', description: '',
      issueDate: '2026-01-10', firstDueDate: '2026-02-10', installments: 2 }
    expect(financeTitleInputSchema.parse({ ...base, total: '1.234,56' }).total).toBe('1234.56')
    expect(financeTitleInputSchema.parse({ ...base, total: '99.9' }).total).toBe('99.9')
    expect(financeTitleInputSchema.safeParse({ ...base, total: '0' }).success).toBe(false)
    expect(financeTitleInputSchema.safeParse({ ...base, total: '10', firstDueDate: '2026-01-01' }).success).toBe(false)
  })

  it('exige uma ou duas aprovações e aplica a segregação de funções', () => {
    expect(requiredApprovals('receivable', 50_000_00)).toBe(0)
    expect(requiredApprovals('payable', 10_000_00)).toBe(1)
    expect(requiredApprovals('payable', 10_000_01)).toBe(2)
    expect(approvalBlock({ actorId: 'ana', createdBy: 'ana', approvers: [] })).toMatch(/cadastrou/)
    expect(approvalBlock({ actorId: 'bia', createdBy: 'ana', approvers: ['bia'] })).toMatch(/diferente/)
    expect(approvalBlock({ actorId: 'bia', createdBy: 'ana', approvers: [] })).toBeUndefined()
    expect(settleBlock({ actorId: 'bia', approvers: ['bia'], approval: 'approved' })).toMatch(/aprovou/)
    expect(settleBlock({ actorId: 'caio', approvers: ['bia'], approval: 'pending' })).toMatch(/aprovado/)
    expect(settleBlock({ actorId: 'caio', approvers: ['bia'], approval: 'approved' })).toBeUndefined()
  })

  it('lê o extrato OFX e sugere a parcela pelo valor e pela data', () => {
    const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260212120000[-3:BRT]<TRNAMT>-1500.00<FITID>A1<MEMO>PAGTO FORNECEDOR
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260215<TRNAMT>2300,50<FITID>A2<NAME>CLIENTE
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`
    const lines = parseOfx(ofx)
    expect(lines).toEqual([
      { id: 'A1', date: '2026-02-12', cents: -150_000, memo: 'PAGTO FORNECEDOR' },
      { id: 'A2', date: '2026-02-15', cents: 230_050, memo: 'CLIENTE' },
    ])
    const matches = matchStatement(lines, [
      { id: 'p-far', kind: 'payable', dueDate: '2026-02-20', cents: 150_000 },
      { id: 'p-near', kind: 'payable', dueDate: '2026-02-10', cents: 150_000 },
      { id: 'r-1', kind: 'receivable', dueDate: '2026-02-15', cents: 230_000 },
    ])
    expect(matches.map(match => match.installmentId)).toEqual(['p-near', undefined])
  })
})
