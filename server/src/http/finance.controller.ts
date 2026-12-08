import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { approvalDecisionSchema, bankAccountInputSchema, categoryInputSchema, financeTitleInputSchema, settleInputSchema } from '../../../src/domain/finance-titles'
import { FinanceService } from '../finance'
import { SessionGuard, type PilotRequest } from '../security'
import { parse, parseId, requireJson } from './common'

const statementSchema = z.strictObject({ content: z.string().min(10).max(1_000_000) })

@Controller('pilot/finance')
@UseGuards(SessionGuard)
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  overview(@Req() request: PilotRequest) { return this.finance.overview(request.actor) }

  @Post('titles')
  @HttpCode(204)
  create(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.finance.createTitle(request.actor, parse(financeTitleInputSchema, body))
  }

  @Patch('titles/:id/decision')
  @HttpCode(204)
  decide(@Req() request: PilotRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.finance.decide(request.actor, parseId(id), parse(approvalDecisionSchema, body).decision)
  }

  @Patch('titles/:id/cancel')
  @HttpCode(204)
  cancel(@Req() request: PilotRequest, @Param('id') id: string) { return this.finance.cancel(request.actor, parseId(id)) }

  @Patch('installments/:id/settle')
  @HttpCode(204)
  settle(@Req() request: PilotRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    const input = parse(settleInputSchema.extend({ statementRef: z.string().max(80).optional() }), body)
    return this.finance.settle(request.actor, parseId(id), input)
  }

  @Post('bank-accounts')
  @HttpCode(204)
  bankAccount(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.finance.saveBankAccount(request.actor, parse(bankAccountInputSchema, body))
  }

  @Post('categories')
  @HttpCode(204)
  category(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.finance.saveCategory(request.actor, parse(categoryInputSchema, body))
  }

  @Post('reconcile')
  @HttpCode(200)
  reconcile(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.finance.reconcile(request.actor, parse(statementSchema, body).content)
  }
}
