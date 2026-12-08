import { z } from 'zod'
import { validCnpj } from './contracts'

/**
 * Fase 4 — RH e DP cadastral (HO-05). Regras PROVISÓRIAS, a validar com o DP:
 * - colaborador CLT ou PJ, com checklist de admissão por tipo de vínculo;
 * - férias CLT: 30 dias por período aquisitivo de 12 meses; até 3 frações, uma com ao menos 14 dias e as demais com ao menos 5;
 * - PJ não tem férias; a nota fiscal mensal do prestador gera uma conta a pagar;
 * - remuneração e CPF completo são dados sensíveis: exigem a permissão de remuneração; sem ela, o CPF aparece mascarado.
 *   (O registro de cada leitura desses dados na auditoria ainda está pendente.)
 */
export const contractTypes = { clt: 'CLT', pj: 'PJ' } as const
export type ContractType = keyof typeof contractTypes

export const admissionSteps: Record<ContractType, string[]> = {
  clt: ['Documentos pessoais recebidos', 'Exame admissional', 'CTPS digital e eSocial (S-2200)', 'Conta salário informada',
    'Benefícios cadastrados', 'Acessos e equipamentos entregues', 'Integração realizada'],
  pj: ['Contrato de prestação assinado', 'Cartão CNPJ e certidões', 'Dados bancários da PJ', 'Acessos e equipamentos entregues', 'Integração realizada'],
}

export function validCpf(value: string) {
  const digits = value.replace(/\D/g, '')
  if (digits.length !== 11 || /^(\d)\1+$/.test(digits)) return false
  const check = (length: number) => {
    const sum = [...digits.slice(0, length)].reduce((total, digit, index) => total + Number(digit) * (length + 1 - index), 0)
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10])
}

const money = z.string().trim().transform(value => (value.includes(',') ? value.replace(/\./g, '') : value).replace(',', '.'))
  .refine(value => /^\d{1,10}(\.\d{1,2})?$/.test(value), 'Informe um valor com até duas casas decimais.')

export const employeeInputSchema = z.strictObject({
  name: z.string().trim().min(3).max(120),
  cpf: z.string().trim().refine(validCpf, 'Informe um CPF válido.'),
  contractType: z.enum(['clt', 'pj']),
  role: z.string().trim().min(2).max(80),
  unitId: z.string().min(1, 'Selecione a unidade.'),
  userId: z.string(),
  admissionDate: z.iso.date('Informe a data de admissão ou início.'),
  weeklyHours: z.coerce.number().int().min(1).max(44, 'A jornada CLT padrão tem até 44 horas semanais.'),
  pay: money,
  pjCnpj: z.string().trim(),
}).superRefine((input, context) => {
  if (input.contractType === 'pj' && !validCnpj(input.pjCnpj)) context.addIssue({ code: 'custom', path: ['pjCnpj'], message: 'Informe o CNPJ da PJ.' })
})
export type EmployeeInput = z.infer<typeof employeeInputSchema>

export const terminationSchema = z.strictObject({ date: z.iso.date(), reason: z.string().trim().min(3).max(200) })
export const vacationRequestSchema = z.strictObject({ startsOn: z.iso.date(), days: z.coerce.number().int().min(5).max(30) })
export const pjInvoiceSchema = z.strictObject({
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use o formato AAAA-MM.'), amount: money, documentRef: z.string().trim().min(1).max(60),
  dueDate: z.iso.date(),
})

const addYears = (date: string, years: number) => `${Number(date.slice(0, 4)) + years}${date.slice(4)}`

export const maskedPayLabel = 'R$ •••••'

/** Mascara o CPF no padrão ***.***.***-XX preservando apenas os 2 dígitos finais. */
export function maskCpfDisplay(cpf: string) {
  const digits = cpf.replace(/\D/g, '')
  const suffix = digits.length >= 2 ? digits.slice(-2) : '**'
  return `***.***.***-${suffix}`
}

/** Formata um CPF completo (11 dígitos) ou retorna a versão mascarada caso já venha ocultada pelo servidor. */
export function formatCpfDisplay(cpf: string) {
  const digits = cpf.replace(/\D/g, '')
  if (digits.length === 11 && /^\d{11}$/.test(cpf.trim())) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`
  }
  return maskCpfDisplay(cpf)
}

export function formatCnpjDisplay(cnpj: string | null | undefined) {
  if (!cnpj) return ''
  const digits = cnpj.replace(/\D/g, '')
  if (digits.length !== 14) return cnpj
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`
}

export function addDaysIso(date: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date
  const [year, month, day] = date.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1, day + days))
  return target.toISOString().slice(0, 10)
}

export function tenureLabel(admissionDate: string, endDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(admissionDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return '—'
  const [y1, m1, d1] = admissionDate.split('-').map(Number)
  const [y2, m2, d2] = endDate.split('-').map(Number)
  let months = (y2 - y1) * 12 + (m2 - m1)
  if (d2 < d1) months -= 1
  if (months <= 0) return 'Menos de 1 mês'
  const years = Math.floor(months / 12)
  const rem = months % 12
  if (years === 0) return `${rem} ${rem === 1 ? 'mês' : 'meses'}`
  if (rem === 0) return `${years} ${years === 1 ? 'ano' : 'anos'}`
  return `${years} ${years === 1 ? 'ano' : 'anos'} e ${rem} ${rem === 1 ? 'mês' : 'meses'}`
}

/** Indica acúmulo de saldo igual ou superior a 30 dias (alerta para programação / risco de vencimento). */
export function hasExpiringVacation(periods: { starts: string; ends: string; days: number }[], available: number) {
  return available >= 30 || periods.filter(period => period.days > 0).length >= 2
}

/** Períodos aquisitivos completos até `today` e o saldo de cada um, consumindo as férias aprovadas do mais antigo para o mais novo. */
export function vacationBalance(admissionDate: string, today: string, taken: number[]) {
  const periods: { starts: string; ends: string; days: number }[] = []
  for (let year = 0; addYears(admissionDate, year + 1) <= today; year++) {
    periods.push({ starts: addYears(admissionDate, year), ends: addYears(admissionDate, year + 1), days: 30 })
  }
  let used = taken.reduce((sum, days) => sum + days, 0)
  for (const period of periods) {
    const consumed = Math.min(period.days, used)
    period.days -= consumed
    used -= consumed
  }
  return { periods, available: periods.reduce((sum, period) => sum + period.days, 0) }
}

/** Confere o fracionamento de um período: até 3 frações, uma de 14 dias ou mais, as demais com 5 ou mais. */
export function vacationSplitBlock(fractions: number[]) {
  if (fractions.length > 3) return 'As férias podem ser divididas em no máximo 3 períodos.'
  if (fractions.some(days => days < 5)) return 'Cada período de férias deve ter ao menos 5 dias.'
  const total = fractions.reduce((sum, days) => sum + days, 0)
  if (total > 30) return 'O total de férias do período aquisitivo é de 30 dias.'
  const remaining = 30 - total
  if (!fractions.some(days => days >= 14) && remaining < 14) return 'Um dos períodos de férias precisa ter ao menos 14 dias.'
  return undefined
}
