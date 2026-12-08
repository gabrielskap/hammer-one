import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Req, Res, UseGuards } from '@nestjs/common'
import type { Response } from 'express'
import { attachmentUploadSchema } from '../../../src/domain/attachments'
import { AttachmentsService } from '../attachments'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller()
@UseGuards(SessionGuard)
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get('records/:id/attachments')
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.attachments.list(request.actor, parseId(id))
  }

  @Post('records/:id/attachments')
  @HttpCode(204)
  upload(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.attachments.upload(request.actor, parseId(id), parse(attachmentUploadSchema, body))
  }

  @Get('attachments/:id')
  async download(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Res() response: Response) {
    const file = await this.attachments.download(request.actor, parseId(id))
    response.setHeader('Content-Type', file.contentType)
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`)
    response.send(file.content)
  }

  @Delete('attachments/:id')
  @HttpCode(204)
  archive(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.attachments.archive(request.actor, parseId(id))
  }
}
