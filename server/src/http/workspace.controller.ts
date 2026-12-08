import { Body, Controller, Get, Header, HttpCode, Param, Post, Put, Req, Res, UseGuards } from '@nestjs/common'
import type { Response } from 'express'
import { z } from 'zod'
import { auditQuerySchema } from '../../../src/domain/audit'
import { settingsSchema } from '../../../src/domain/model'
import { companyProfileSchema, integrationIds, integrationInputSchema, lgpdPolicySchema } from '../../../src/domain/settings-modules'
import { AuditService } from '../audit'
import { AuthConfig } from '../auth-config'
import { Database } from '../database'
import { OperationsService } from '../operations'
import { ProjectsService } from '../projects'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { SettingsModulesService } from '../settings-modules'
import { parse, requireJson } from './common'

@Controller()
export class WorkspaceController {
  constructor(private readonly projects: ProjectsService, private readonly operations: OperationsService,
    private readonly audit: AuditService, private readonly authConfig: AuthConfig, private readonly database: Database,
    private readonly settingsModules: SettingsModulesService) {}

  /** Usado pelo proxy e pelo monitoramento. Não exige sessão e não expõe detalhes do banco. */
  @Get('health')
  @Header('Cache-Control', 'no-store')
  async health(@Res({ passthrough: true }) response: Response) {
    try {
      await this.database.pool.query('SELECT 1')
      return { status: 'ok', database: 'ok' }
    } catch {
      response.status(503)
      return { status: 'unavailable', database: 'unavailable' }
    }
  }

  @Get('workspace')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  async workspace(@Req() request: AuthenticatedRequest) {
    return { ...await this.projects.workspace(request.actor), auth: this.authConfig.options }
  }

  @Get('audit')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  auditPage(@Req() request: AuthenticatedRequest) {
    return this.audit.list(request.actor, parse(auditQuerySchema, request.query))
  }

  @Get('audit/export')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="hammer-one-auditoria.csv"')
  auditExport(@Req() request: AuthenticatedRequest) {
    return this.audit.exportCsv(request.actor, parse(auditQuerySchema, request.query))
  }

  @Put('settings')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveSettings(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.operations.saveSettings(request.actor, parse(settingsSchema, body))
  }

  @Put('settings/company')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveCompanyProfile(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.settingsModules.saveCompanyProfile(request.actor, parse(companyProfileSchema, body))
  }

  @Get('settings/integrations')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  listIntegrations(@Req() request: AuthenticatedRequest) {
    return this.settingsModules.listIntegrations(request.actor)
  }

  @Put('settings/integrations/:id')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveIntegration(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    const parsedId = parse(z.enum(integrationIds), id)
    const input = parse(integrationInputSchema, { ...(typeof body === 'object' && body ? body : {}), id: parsedId })
    return this.settingsModules.saveIntegration(request.actor, input)
  }

  @Post('settings/integrations/:id/test')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  testIntegration(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    requireJson(request)
    return this.settingsModules.testIntegration(request.actor, parse(z.enum(integrationIds), id))
  }

  @Get('settings/lgpd')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  lgpdOverview(@Req() request: AuthenticatedRequest) {
    return this.settingsModules.getLgpdOverview(request.actor)
  }

  @Put('settings/lgpd')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveLgpdPolicy(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.settingsModules.saveLgpdPolicy(request.actor, parse(lgpdPolicySchema, body))
  }

  @Post('lgpd/accept')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  acceptLgpd(@Req() request: AuthenticatedRequest) {
    requireJson(request)
    return this.settingsModules.acceptLgpd(
      request.actor,
      request.ip ?? request.socket.remoteAddress ?? '',
      request.header('user-agent') ?? '',
    )
  }

  @Put('notifications/read')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  markNotifications(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    const { seenThrough } = parse(z.object({ seenThrough: z.iso.datetime().refine(date => !date.startsWith('0000')) }), body)
    return this.operations.markNotifications(request.actor, seenThrough)
  }
}
