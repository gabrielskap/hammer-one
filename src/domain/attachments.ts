import { z } from 'zod'

/** Tipos aceitos e limite provisório (1 MB), enviados em base64 no JSON da API. */
export const attachmentTypes = {
  'application/pdf': 'PDF',
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'text/plain': 'Texto',
  'text/csv': 'CSV',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
} as const
export const attachmentMaxBytes = 1024 * 1024

export const attachmentUploadSchema = z.strictObject({
  fileName: z.string().trim().min(1).max(160)
    .refine(name => !/[\\/:*?"<>|]/.test(name) && [...name].every(char => char.charCodeAt(0) >= 32), 'Use um nome de arquivo sem caracteres especiais.'),
  contentType: z.enum(Object.keys(attachmentTypes) as (keyof typeof attachmentTypes)[], 'Tipo de arquivo não aceito.'),
  data: z.string().min(1).max(Math.ceil(attachmentMaxBytes / 3) * 4 + 4).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Conteúdo do arquivo inválido.'),
})
export type AttachmentUpload = z.infer<typeof attachmentUploadSchema>

export const attachmentListSchema = z.object({
  attachments: z.array(z.object({
    id: z.string(), fileName: z.string(), contentType: z.string(), sizeBytes: z.number(), uploadedAt: z.iso.datetime(), uploadedBy: z.string(),
  })),
  canUpload: z.boolean(),
})
export type AttachmentList = z.infer<typeof attachmentListSchema>
