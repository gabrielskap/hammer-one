import { BadRequestException, ConflictException } from '@nestjs/common'
import { z } from 'zod'

/** Versão esperada enviada pelo cliente ao editar: o `updatedAt` que ele leu. Ausente, a escrita não verifica conflito. */
export const expectedVersionSchema = z.object({ expectedUpdatedAt: z.iso.datetime().optional() })

/** Separa a versão esperada do restante do corpo, para validar os dados com schemas estritos. */
export function splitVersion(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { expectedUpdatedAt: undefined, values: body }
  const { expectedUpdatedAt, ...values } = body as Record<string, unknown>
  const version = expectedVersionSchema.safeParse({ expectedUpdatedAt })
  if (!version.success) throw new BadRequestException('Versão do registro inválida.')
  return { expectedUpdatedAt: version.data.expectedUpdatedAt, values }
}

export function requireCurrentVersion(current: Date, expected?: string) {
  if (expected && current.toISOString() !== expected) {
    throw new ConflictException('Outra pessoa alterou este registro. Feche o formulário e abra-o de novo para revisar a versão atual.')
  }
}
