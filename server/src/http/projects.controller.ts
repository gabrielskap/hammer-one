import { Body, Controller, Delete, HttpCode, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { projectInputSchema, taskInputSchema, taskStatusSchema } from '../../../src/domain/model'
import { projectHoursInputSchema } from '../../../src/domain/project-hours'
import { splitVersion } from '../concurrency'
import { ProjectsService } from '../projects'
import { SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, parseId, requireJson } from './common'

@Controller('projects')
@UseGuards(SessionGuard)
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Post()
  @HttpCode(204)
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveProject(request.actor, parse(projectInputSchema, body))
  }

  @Put(':projectId')
  @HttpCode(204)
  update(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveProject(request.actor, parse(projectInputSchema, body), parseId(projectId))
  }

  @Post(':projectId/tasks')
  @HttpCode(204)
  createTask(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveTask(request.actor, parseId(projectId), parse(taskInputSchema, body))
  }

  @Put(':projectId/tasks/:taskId')
  @HttpCode(204)
  updateTask(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveTask(request.actor, parseId(projectId), parse(taskInputSchema, body), parseId(taskId))
  }

  @Patch(':projectId/tasks/:taskId/status')
  @HttpCode(204)
  moveTask(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() body: unknown) {
    requireJson(request)
    const { status } = parse(z.object({ status: taskStatusSchema }), body)
    return this.projects.moveTask(request.actor, parseId(projectId), parseId(taskId), status)
  }

  @Delete(':projectId/tasks/:taskId')
  @HttpCode(204)
  archiveTask(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('taskId') taskId: string) {
    return this.projects.archiveTask(request.actor, parseId(projectId), parseId(taskId))
  }

  @Post(':projectId/hours')
  @HttpCode(204)
  createHours(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Body() body: unknown) {
    requireJson(request)
    return this.projects.saveHours(request.actor, parseId(projectId), parse(projectHoursInputSchema, body))
  }

  @Put(':projectId/hours/:hoursId')
  @HttpCode(204)
  updateHours(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('hoursId') hoursId: string, @Body() body: unknown) {
    requireJson(request)
    const { expectedUpdatedAt, values } = splitVersion(body)
    return this.projects.saveHours(request.actor, parseId(projectId), parse(projectHoursInputSchema, values), parseId(hoursId), expectedUpdatedAt)
  }

  @Delete(':projectId/hours/:hoursId')
  @HttpCode(204)
  archiveHours(@Req() request: AuthenticatedRequest, @Param('projectId') projectId: string, @Param('hoursId') hoursId: string) {
    return this.projects.archiveHours(request.actor, parseId(projectId), parseId(hoursId))
  }
}
