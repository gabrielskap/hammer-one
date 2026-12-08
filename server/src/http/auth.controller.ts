import { Body, Controller, Get, Header, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { AuthConfig } from '../auth-config'
import { CorporateLogin } from '../oidc'
import { passwordChangeSchema } from '../../../src/domain/model'
import { AuthService, SessionGuard, type AuthenticatedRequest } from '../security'
import { parse, requireJson } from './common'

const credentials = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()), password: z.string().min(1).max(128) })

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly authConfig: AuthConfig, private readonly corporate: CorporateLogin) {}

  @Get('options')
  @Header('Cache-Control', 'no-store')
  options() { return this.authConfig.options }

  @Get('corporate/start')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  startCorporate(@Req() request: Request, @Res() response: Response) { return this.corporate.start(request, response) }

  @Get('corporate/callback')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  finishCorporate(@Req() request: Request, @Res() response: Response) { return this.corporate.finish(request, response) }

  @Post('login')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async login(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    requireJson(request)
    const input = parse(credentials, body)
    await this.auth.login(input.email, input.password, request, response)
  }

  @Post('password')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionGuard)
  async changePassword(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    requireJson(request)
    const input = parse(passwordChangeSchema, body)
    await this.auth.changePassword(request.actor, input.currentPassword, input.newPassword, request)
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    requireJson(request)
    await this.auth.logout(request, response)
  }
}
