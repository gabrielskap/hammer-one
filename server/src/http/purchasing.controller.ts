import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { purchaseDecisionSchema, purchaseRequestInputSchema, quoteInputSchema, receiptInputSchema } from '../../../src/domain/purchasing'
import { PurchasingService } from '../purchasing'
import { SessionGuard, type PilotRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller('pilot/purchases')
@UseGuards(SessionGuard)
export class PurchasingController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  overview(@Req() request: PilotRequest) { return this.purchasing.overview(request.actor) }

  @Post()
  @HttpCode(204)
  create(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.create(request.actor, parse(purchaseRequestInputSchema, body))
  }

  @Post(':id/quotes')
  @HttpCode(204)
  quote(@Req() request: PilotRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.addQuote(request.actor, parseId(id), parse(quoteInputSchema, body))
  }

  @Patch(':id/decision')
  @HttpCode(204)
  decide(@Req() request: PilotRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.decide(request.actor, parseId(id), parse(purchaseDecisionSchema, body))
  }

  @Patch(':id/order')
  @HttpCode(204)
  order(@Req() request: PilotRequest, @Param('id') id: string) { return this.purchasing.order(request.actor, parseId(id)) }

  @Patch(':id/receipt')
  @HttpCode(204)
  receive(@Req() request: PilotRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.receive(request.actor, parseId(id), parse(receiptInputSchema, body))
  }
}
