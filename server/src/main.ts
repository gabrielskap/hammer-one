import 'reflect-metadata'
import { BadRequestException, Body, Controller, Get, Header, HttpCode, Module, Param, Patch, Post, Put, Req, Res, UseGuards, UnsupportedMediaTypeException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { projectInputSchema, taskInputSchema, taskStatusSchema } from '../../src/domain/model'
import { Database } from './database'
import { ProjectsService } from './projects'
import { AuthService, SessionGuard, type PilotRequest } from './security'

const credentials = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()), password: z.string().min(1).max(128) })
const identifier = z.string().regex(/^[a-z0-9-]{1,64}$/i)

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
  constructor(private readonly auth: AuthService, private readonly projects: ProjectsService) {}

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
  workspace(@Req() request: PilotRequest) { return this.projects.workspace(request.actor) }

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
}

@Module({ controllers: [PilotController], providers: [Database, AuthService, SessionGuard, ProjectsService] })
class PilotModule {}

async function bootstrap() {
  const port = Number(process.env.HAMMER_PILOT_PORT ?? '4300')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('HAMMER_PILOT_PORT inválida.')
  const app = await NestFactory.create(PilotModule, { logger: ['log', 'warn', 'error'] })
  app.setGlobalPrefix('api')
  app.enableShutdownHooks()
  await app.listen(port, '127.0.0.1')
}

void bootstrap().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao iniciar a API.'); process.exitCode = 1 })
