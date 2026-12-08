import { Body, Controller, Get, Header, HttpCode, Param, Patch, Put, Req, UseGuards } from '@nestjs/common'
import { billingTermsSchema, costRateSchema, hoursReviewSchema } from '../../../src/domain/billing'
import { BillingService } from '../billing'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller()
@UseGuards(SessionGuard)
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('projects/:projectId/finance')
  @Header('Cache-Control', 'no-store')
  finance(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string) {
    return this.billing.finance(request.actor, parseId(projectId))
  }

  @Put('projects/:projectId/billing')
  @HttpCode(204)
  saveTerms(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    requireJson(request)
    return this.billing.saveTerms(request.actor, parseId(projectId), parse(billingTermsSchema, body))
  }

  @Patch('projects/:projectId/hours/:hoursId/review')
  @HttpCode(204)
  reviewHours(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('hoursId') hoursId: string, @Body() body: unknown) {
    requireJson(request)
    const { status } = parse(hoursReviewSchema, body)
    return this.billing.reviewHours(request.actor, parseId(projectId), parseId(hoursId), status)
  }

  @Patch('records/:id/approve')
  @HttpCode(204)
  approveMeasurement(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.billing.approveMeasurement(request.actor, parseId(id))
  }

  @Get('cost-rates')
  @Header('Cache-Control', 'no-store')
  costRates(@Req() request: AuthenticatedRequest) {
    return this.billing.costRates(request.actor)
  }

  @Put('cost-rates')
  @HttpCode(204)
  saveCostRate(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.billing.saveCostRate(request.actor, parse(costRateSchema, body))
  }
}
