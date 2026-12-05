import 'reflect-metadata'
import { BadRequestException, Body, Controller, Get, Header, HttpCode, Module, Param, Patch, Post, Put, Req, Res, UseGuards, UnsupportedMediaTypeException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { importBatchSchema } from '../../src/domain/imports'
import { orgInputSchema, pilotAccountInputSchema, profileInputSchema, projectInputSchema, requestDecisionSchema, requestInputSchema,
  settingsSchema, taskInputSchema, taskStatusSchema, workRecordFields } from '../../src/domain/model'
import { projectHoursInputSchema } from '../../src/domain/project-hours'
import { AdminService } from './admin'
import { AuthConfig } from './auth-config'
import { Database, validateProductionRuntime } from './database'
import { ImportsService } from './imports'
import { CorporateLogin } from './oidc'
import { OperationsService } from './operations'
import { ProjectsService } from './projects'
import { AuthService, SessionGuard, type PilotRequest } from './security'

const credentials = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()), password: z.string().min(1).max(128) })
const identifier = z.string().regex(/^[a-z0-9-]{1,64}$/i)
const directory = z.enum(['users', 'profiles', 'units'])
const activation = z.object({ active: z.boolean() })

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new BadRequestException(result.error.issues[0]?.message ?? 'Revise os dados informados.')
  return result.data
}

function requireJson(request: Request) {
  if (!request.is('application/json')) throw new UnsupportedMediaTypeException('Use application/json.')
}

@Controller('pilot')
class PilotController {
  constructor(private readonly auth: AuthService, private readonly projects: ProjectsService, private readonly admin: AdminService,
    private readonly authConfig: AuthConfig, private readonly corporate: CorporateLogin,
    private readonly operations: OperationsService, private readonly imports: ImportsService) {}

  @Get('auth/options')
  @Header('Cache-Control', 'no-store')
  options() { return this.authConfig.options }

  @Get('auth/corporate/start')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  startCorporate(@Req() request: Request, @Res() response: Response) { return this.corporate.start(request, response) }

  @Get('auth/corporate/callback')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  finishCorporate(@Req() request: Request, @Res() response: Response) { return this.corporate.finish(request, response) }

  @Post('auth/login')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async login(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    requireJson(request)
    const input = parse(credentials, body)
    await this.auth.login(input.email, input.password, request, response)
  }

  @Post('auth/logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    requireJson(request)
    await this.auth.logout(request, response)
  }

  @Get('workspace')
  @UseGuards(SessionGuard)
  @Header('Cache-Control', 'no-store')
  async workspace(@Req() request: PilotRequest) {
    return { ...await this.projects.workspace(request.actor), auth: this.authConfig.options }
  }

  private saveDirectory(request: PilotRequest, collection: string, body: unknown, id?: string) {
    requireJson(request)
    switch (parse(directory, collection)) {
      case 'users': return this.admin.saveUser(request.actor, parse(pilotAccountInputSchema, body), id)
      case 'profiles': return this.admin.saveProfile(request.actor, parse(profileInputSchema, body), id)
      case 'units': return this.admin.saveUnit(request.actor, parse(orgInputSchema, body), id)
    }
  }

  @Post('directory/:collection')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  createDirectory(@Req() request: PilotRequest, @Param('collection') collection: string, @Body() body: unknown) {
    return this.saveDirectory(request, collection, body)
  }

  @Put('directory/:collection/:id')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  updateDirectory(@Req() request: PilotRequest, @Param('collection') collection: string, @Param('id') id: string, @Body() body: unknown) {
    return this.saveDirectory(request, collection, body, parse(identifier, id))
  }

  @Patch('directory/:collection/:id/active')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  activateDirectory(@Req() request: PilotRequest, @Param('collection') collection: string, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    const itemId = parse(identifier, id)
    const { active } = parse(activation, body)
    switch (parse(directory, collection)) {
      case 'users': return this.admin.setUserActive(request.actor, itemId, active)
      case 'profiles': return this.admin.setProfileActive(request.actor, itemId, active)
      case 'units': return this.admin.setUnitActive(request.actor, itemId, active)
    }
  }

  @Post('projects')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveProject(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveProject(request.actor, parse(projectInputSchema, body))
  }

  @Put('projects/:projectId')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  updateProject(@Req() request: PilotRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveProject(request.actor, parse(projectInputSchema, body), parse(identifier, projectId))
  }

  @Post('projects/:projectId/tasks')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveTask(@Req() request: PilotRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveTask(request.actor, parse(identifier, projectId), parse(taskInputSchema, body))
  }

  @Put('projects/:projectId/tasks/:taskId')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  updateTask(@Req() request: PilotRequest, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveTask(request.actor, parse(identifier, projectId), parse(taskInputSchema, body), parse(identifier, taskId))
  }

  @Patch('projects/:projectId/tasks/:taskId/status')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  moveTask(@Req() request: PilotRequest, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() body: unknown) {
    requireJson(request)
    const { status } = parse(z.object({ status: taskStatusSchema }), body)
    return this.projects.moveTask(request.actor, parse(identifier, projectId), parse(identifier, taskId), status)
  }

  @Post('projects/:projectId/hours')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  createHours(@Req() request: PilotRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveHours(request.actor, parse(identifier, projectId), parse(projectHoursInputSchema, body))
  }

  @Put('projects/:projectId/hours/:hoursId')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  updateHours(@Req() request: PilotRequest, @Param('projectId') projectId: string, @Param('hoursId') hoursId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveHours(request.actor, parse(identifier, projectId), parse(projectHoursInputSchema, body), parse(identifier, hoursId))
  }

  @Put('settings')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveSettings(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.operations.saveSettings(request.actor, parse(settingsSchema, body))
  }

  @Post('requests')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  createRequest(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.operations.createRequest(request.actor, parse(requestInputSchema, body))
  }

  @Patch('requests/:id/decision')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  reviewRequest(@Req() request: PilotRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    const { status } = parse(z.object({ status: requestDecisionSchema }), body)
    return this.operations.reviewRequest(request.actor, parse(identifier, id), status)
  }

  @Post('records')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  saveRecord(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.operations.saveRecord(request.actor, parse(workRecordFields, body))
  }

  @Put('records/:id')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  updateRecord(@Req() request: PilotRequest, @Param('id') id: string, @Body() body: unknown) {
    requireJson(request)
    return this.operations.saveRecord(request.actor, parse(workRecordFields, body), parse(identifier, id))
  }

  @Post('imports')
  @UseGuards(SessionGuard)
  @HttpCode(200)
  executeImport(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    return this.imports.execute(request.actor, parse(importBatchSchema, body))
  }

  @Put('notifications/read')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  markNotifications(@Req() request: PilotRequest, @Body() body: unknown) {
    requireJson(request)
    const { seenThrough } = parse(z.object({ seenThrough: z.iso.datetime().refine(date => !date.startsWith('0000')) }), body)
    return this.operations.markNotifications(request.actor, seenThrough)
  }
}

@Module({ controllers: [PilotController], providers: [
  Database, AuthConfig, AuthService, CorporateLogin, SessionGuard, ProjectsService, AdminService, OperationsService, ImportsService,
] })
class PilotModule {}

async function bootstrap() {
  validateProductionRuntime()
  const port = Number(process.env.HAMMER_PILOT_PORT ?? '4300')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('HAMMER_PILOT_PORT inválida.')
  const app = await NestFactory.create<NestExpressApplication>(PilotModule, { logger: ['log', 'warn', 'error'] })
  app.useBodyParser('json', { limit: '2mb' })
  app.setGlobalPrefix('api')
  app.enableShutdownHooks()
  try {
    await app.listen(port, '127.0.0.1')
  } catch (error) {
    await app.get(Database).pool.end()
    throw error
  }
}

void bootstrap().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao iniciar a API.'); process.exitCode = 1 })
