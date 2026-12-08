import { Body, Controller, Delete, HttpCode, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { importBatchSchema } from '../../../src/domain/imports'
import { requestDecisionSchema, requestInputSchema, workRecordFields } from '../../../src/domain/model'
import { splitVersion } from '../concurrency'
import { ImportsService } from '../imports'
import { OperationsService } from '../operations'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller()
@UseGuards(SessionGuard)
export class OperationsController {
  constructor(private readonly operations: OperationsService, private readonly imports: ImportsService) {}

  @Post('records')
  @HttpCode(204)
  createRecord(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.operations.saveRecord(request.actor, parse(workRecordFields, body))
  }

  @Put('records/:id')
  @HttpCode(204)
  updateRecord(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    const { expectedUpdatedAt, values } = splitVersion(body)
    return this.operations.saveRecord(request.actor, parse(workRecordFields, values), parseId(id), expectedUpdatedAt)
  }

  @Delete('records/:id')
  @HttpCode(204)
  archiveRecord(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.operations.archiveRecord(request.actor, parseId(id))
  }

  @Post('requests')
  @HttpCode(204)
  createRequest(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.operations.createRequest(request.actor, parse(requestInputSchema, body))
  }

  @Patch('requests/:id/decision')
  @HttpCode(204)
  reviewRequest(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    const { status } = parse(z.object({ status: requestDecisionSchema }), body)
    return this.operations.reviewRequest(request.actor, parseId(id), status)
  }

  @Post('imports')
  @HttpCode(200)
  executeImport(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.imports.execute(request.actor, parse(importBatchSchema, body))
  }
}
