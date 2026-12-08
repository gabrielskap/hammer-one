import { BadRequestException, UnsupportedMediaTypeException } from '@nestjs/common'
import type { Request } from 'express'
import { z } from 'zod'

export const identifier = z.string().regex(/^[a-z0-9-]{1,64}$/i)

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new BadRequestException(result.error.issues[0]?.message ?? 'Revise os dados informados.')
  return result.data
}

export function requireJson(request: Request) {
  if (!request.is('application/json')) throw new UnsupportedMediaTypeException('Use application/json.')
}

export const parseId = (value: string) => parse(identifier, value)
