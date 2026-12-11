import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { clientInputSchema, contractInputSchema, dealInputSchema, signatureInputSchema, stageChangeSchema, templateInputSchema } from '../../../src/domain/contracts'
import { crmEntryInputSchema, crmEntryTransitionSchema } from '../../../src/domain/crm'
import { ContractsService } from '../contracts'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller()
@UseGuards(SessionGuard)
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get('contracts')
  @Header('Cache-Control', 'no-store')
  overview(@Req() request: AuthenticatedRequest) { return this.contracts.overview(request.actor) }

  @Post('contracts/templates')
  @HttpCode(204)
  createTemplate(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.saveTemplate(request.actor, parse(templateInputSchema, body))
  }

  @Put('contracts/templates/:id')
  @HttpCode(204)
  reviseTemplate(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.saveTemplate(request.actor, parse(templateInputSchema, body), parseId(id))
  }

  @Post('contracts')
  @HttpCode(204)
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.createContract(request.actor, parse(contractInputSchema, body))
  }

  @Patch('contracts/:id/issue')
  @HttpCode(204)
  issue(@Req() request: AuthenticatedRequest, @Param('id') id: string) { return this.contracts.transition(request.actor, parseId(id), 'issued') }

  @Patch('contracts/:id/signature')
  @HttpCode(204)
  sign(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.transition(request.actor, parseId(id), 'signed', parse(signatureInputSchema, body))
  }

  @Patch('contracts/:id/cancel')
  @HttpCode(204)
  cancel(@Req() request: AuthenticatedRequest, @Param('id') id: string) { return this.contracts.transition(request.actor, parseId(id), 'cancelled') }

  @Get('crm')
  @Header('Cache-Control', 'no-store')
  crm(@Req() request: AuthenticatedRequest) { return this.contracts.crmOverview(request.actor) }

  @Get('crm/records')
  @Header('Cache-Control', 'no-store')
  entries(@Req() request: AuthenticatedRequest) { return this.contracts.crmEntries(request.actor) }

  @Post('crm/records')
  @HttpCode(204)
  createEntry(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.createCrmEntry(request.actor, parse(crmEntryInputSchema, body))
  }

  @Patch('crm/records/:id/status')
  @HttpCode(204)
  transitionEntry(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.transitionCrmEntry(request.actor, parseId(id), parse(crmEntryTransitionSchema, body).status)
  }

  @Post('crm/clients')
  @HttpCode(204)
  client(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.createClient(request.actor, parse(clientInputSchema.extend({ unitId: z.string().min(1) }), body))
  }

  @Post('crm/deals')
  @HttpCode(204)
  deal(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.createDeal(request.actor, parse(dealInputSchema, body))
  }

  @Patch('crm/deals/:id/stage')
  @HttpCode(204)
  move(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.contracts.moveDeal(request.actor, parseId(id), parse(stageChangeSchema, body))
  }
}
