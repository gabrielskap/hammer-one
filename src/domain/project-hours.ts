import { z } from 'zod'
import { books, projectHoursBook } from './books'
import { workRecordInputSchema, type WorkRecordInput } from './model'

const record = workRecordInputSchema.shape
export const projectHoursInputSchema = z.strictObject({
  title: record.title,
  kind: z.enum(books[projectHoursBook].kinds, 'Selecione um tipo de apontamento.'),
  date: z.iso.date('Informe a data do apontamento.').refine(date => !date.startsWith('0000'), 'Informe uma data válida.'),
  number: record.number.refine(
    value => /^\d{1,2}(\.\d{1,2})?$/.test(value) && Number(value) > 0 && Number(value) <= 24,
    'Informe de 0,01 a 24 horas, com até duas casas decimais.',
  ),
  detail: record.detail,
  taskId: record.taskId,
})

export type ProjectHoursInput = z.infer<typeof projectHoursInputSchema>

export function projectHoursData({ title, kind, date, number, detail, taskId }: WorkRecordInput) {
  return { title, kind, date, number, detail, ...(taskId === undefined ? {} : { taskId }) }
}

export function hundredthsOfHour(value: string) {
  return Math.round(Number(value) * 100)
}
