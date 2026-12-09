import { Body, Controller, HttpCode, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { accountInputSchema, profileInputSchema } from '../../../src/domain/model'
import { AdminService } from '../admin'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

const directory = z.enum(['users', 'profiles'])
const activation = z.object({ active: z.boolean() })

@Controller('directory')
@UseGuards(SessionGuard)
export class DirectoryController {
  constructor(private readonly admin: AdminService) {}

  private save(request: AuthenticatedRequest, collection: string, body: unknown, id?: string) {
    requireJson(request)
    switch (parse(directory, collection)) {
      case 'users': return this.admin.saveUser(request.actor, parse(accountInputSchema, body), id)
      case 'profiles': return this.admin.saveProfile(request.actor, parse(profileInputSchema, body), id)
    }
  }

  @Post(':collection')
  @HttpCode(204)
  create(@Req() request: AuthenticatedRequest, @Param('collection') collection: string, @Body() body: unknown) {
    return this.save(request, collection, body)
  }

  @Put(':collection/:id')
  @HttpCode(204)
  update(@Req() request: AuthenticatedRequest, @Param('collection') collection: string, @Param('id') id: string, @Body() body: unknown) {
    return this.save(request, collection, body, parseId(id))
  }

  @Patch(':collection/:id/active')
  @HttpCode(204)
  activate(@Req() request: AuthenticatedRequest, @Param('collection') collection: string, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    const itemId = parseId(id)
    const { active } = parse(activation, body)
    switch (parse(directory, collection)) {
      case 'users': return this.admin.setUserActive(request.actor, itemId, active)
      case 'profiles': return this.admin.setProfileActive(request.actor, itemId, active)
    }
  }
}
