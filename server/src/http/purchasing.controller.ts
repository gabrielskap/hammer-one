import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { purchaseDecisionSchema, purchaseRequestInputSchema, quoteInputSchema, receiptInputSchema, supplierInputSchema } from '../../../src/domain/purchasing'
import { PurchasingService } from '../purchasing'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller('purchases')
@UseGuards(SessionGuard)
export class PurchasingController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  overview(@Req() request: AuthenticatedRequest) { return this.purchasing.overview(request.actor) }

  @Post()
  @HttpCode(204)
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.create(request.actor, parse(purchaseRequestInputSchema, body))
  }

  @Post('suppliers')
  @HttpCode(204)
  createSupplier(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.createSupplier(request.actor, parse(supplierInputSchema, body))
  }

  @Post(':id/quotes')
  @HttpCode(204)
  quote(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.addQuote(request.actor, parseId(id), parse(quoteInputSchema, body))
  }

  @Patch(':id/decision')
  @HttpCode(204)
  decide(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.decide(request.actor, parseId(id), parse(purchaseDecisionSchema, body))
  }

  @Patch(':id/order')
  @HttpCode(204)
  order(@Req() request: AuthenticatedRequest, @Param('id') id: string) { return this.purchasing.order(request.actor, parseId(id)) }

  @Patch(':id/receipt')
  @HttpCode(204)
  receive(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.purchasing.receive(request.actor, parseId(id), parse(receiptInputSchema, body))
  }
}
