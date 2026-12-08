import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { employeeInputSchema, pjInvoiceSchema, terminationSchema, vacationRequestSchema } from '../../../src/domain/people'
import { PeopleService } from '../people'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller()
@UseGuards(SessionGuard)
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get('people')
  @Header('Cache-Control', 'no-store')
  overview(@Req() request: AuthenticatedRequest) { return this.people.overview(request.actor) }

  @Post('people')
  @HttpCode(204)
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.people.save(request.actor, parse(employeeInputSchema, body))
  }

  @Put('people/:id')
  @HttpCode(204)
  update(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.people.save(request.actor, parse(employeeInputSchema, body), parseId(id))
  }

  @Patch('people/:id/admission/:position')
  @HttpCode(204)
  step(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Param('position') position: string) {
    return this.people.completeStep(request.actor, parseId(id), parse(z.coerce.number().int().min(0).max(50), position))
  }

  @Patch('people/:id/termination')
  @HttpCode(204)
  terminate(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.people.terminate(request.actor, parseId(id), parse(terminationSchema, body))
  }

  @Post('people/:id/vacations')
  @HttpCode(204)
  vacation(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.people.requestVacation(request.actor, parse(vacationRequestSchema, body), parseId(id))
  }

  @Patch('vacations/:id/decision')
  @HttpCode(204)
  decide(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.people.decideVacation(request.actor, parseId(id), parse(z.strictObject({ decision: z.enum(['approved', 'rejected']) }), body).decision)
  }

  @Post('people/:id/pj-invoices')
  @HttpCode(204)
  pjInvoice(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.people.pjInvoice(request.actor, parseId(id), parse(pjInvoiceSchema, body))
  }

  @Get('me/vacations')
  @Header('Cache-Control', 'no-store')
  myVacation(@Req() request: AuthenticatedRequest) { return this.people.myVacation(request.actor) }

  @Post('me/vacations')
  @HttpCode(204)
  requestMine(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.people.requestVacation(request.actor, parse(vacationRequestSchema, body))
  }
}
