import 'reflect-metadata'
import { ConsoleLogger, Logger, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { NextFunction, Request, Response } from 'express'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { AdminService } from './admin'
import { AuditService } from './audit'
import { AttachmentsService } from './attachments'
import { AuthConfig } from './auth-config'
import { AttachmentsController } from './http/attachments.controller'
import { ContractsController } from './http/contracts.controller'
import { FinanceController } from './http/finance.controller'
import { PeopleController } from './http/people.controller'
import { PeopleService } from './people'
import { ContractsService } from './contracts'
import { PurchasingController } from './http/purchasing.controller'
import { FinanceService } from './finance'
import { PurchasingService } from './purchasing'
import { OutboxWorker } from './mailer'
import { BillingService } from './billing'
import { BillingController } from './http/billing.controller'
import { Database, validateProductionRuntime } from './database'
import { AuthController } from './http/auth.controller'
import { DirectoryController } from './http/directory.controller'
import { OperationsController } from './http/operations.controller'
import { ProjectsController } from './http/projects.controller'
import { WorkspaceController } from './http/workspace.controller'
import { ImportsService } from './imports'
import { CorporateLogin } from './oidc'
import { OperationsService } from './operations'
import { ProjectsService } from './projects'
import { AuthService, SessionGuard } from './security'
import { SettingsModulesService } from './settings-modules'
import { setting } from './settings'

@Module({
  controllers: [
    AuthController, WorkspaceController, DirectoryController, ProjectsController, OperationsController, BillingController, AttachmentsController,
    FinanceController, PurchasingController, ContractsController, PeopleController,
  ],
  providers: [
    Database, AuthConfig, AuthService, CorporateLogin, SessionGuard, ProjectsService, AdminService, OperationsService, ImportsService,
    AuditService, BillingService, AttachmentsService, OutboxWorker, FinanceService, PurchasingService,
    ContractsService, PeopleService, SettingsModulesService,
  ],
})
class AppModule {}

const requestLog = new Logger('HTTP')

/** Rotas antigas /api/pilot/* continuam atendidas como /api/* durante a transição (proxies e provedor corporativo). */
function legacyPrefix(request: Request, _response: Response, next: NextFunction) {
  if (request.url === '/api/pilot' || request.url.startsWith('/api/pilot/') || request.url.startsWith('/api/pilot?')) {
    request.url = `/api${request.url.slice('/api/pilot'.length)}`
  }
  next()
}

/** Identificador por requisição, devolvido em X-Request-Id e registrado no log de acesso. */
function requestContext(request: Request, response: Response, next: NextFunction) {
  const incoming = request.header('x-request-id')
  const requestId = incoming && /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : randomUUID()
  const started = process.hrtime.bigint()
  response.setHeader('X-Request-Id', requestId)
  response.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6
    requestLog.log({ requestId, method: request.method, path: request.path, status: response.statusCode, ms: Math.round(ms) })
  })
  next()
}

/** A API só responde JSON ou CSV; a interface estática (quando servida pelo mesmo processo) usa a CSP do SPA. */
function securityHeaders(secure: boolean, serveStatic: boolean) {
  return (request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('Referrer-Policy', 'same-origin')
    if (serveStatic && request.path !== '/api' && !request.path.startsWith('/api/')) {
      response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
      response.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      )
    } else {
      response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
      response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    }
    if (secure) response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    next()
  }
}

function configureStaticFrontend(app: NestExpressApplication) {
  const distDir = resolve(__dirname, '../../../../dist')
  const indexHtml = join(distDir, 'index.html')
  if (!existsSync(indexHtml)) {
    throw new Error('Build do frontend não encontrado em dist/index.html para HAMMER_SERVE_STATIC=1.')
  }
  app.useStaticAssets(distDir, {
    index: false,
    setHeaders: (response: Response, filePath: string) => {
      if (filePath.includes(`${sep}assets${sep}`)) {
        response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
    },
  })
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      request.path !== '/api' &&
      !request.path.startsWith('/api/') &&
      !request.path.startsWith('/assets/')
    ) {
      response.setHeader('Cache-Control', 'no-cache')
      response.sendFile(indexHtml)
      return
    }
    next()
  })
}

async function bootstrap() {
  validateProductionRuntime()
  const port = Number(setting('PORT') ?? process.env.PORT ?? '4300')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('HAMMER_PORT inválida.')
  // Por padrão só o proxy local alcança a API. Em contêiner, HAMMER_HOST=0.0.0.0 expõe a porta à rede interna.
  const host = setting('HOST')?.trim() || '127.0.0.1'
  const serveStatic = setting('SERVE_STATIC') === '1'
  const json = process.env.HAMMER_LOG_FORMAT === 'json' || process.argv.includes('--production')
  const logger = new ConsoleLogger({ json, logLevels: ['log', 'warn', 'error'] })
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger })
  app.disable('x-powered-by')
  if (setting('TRUST_PROXY') === '1') app.set('trust proxy', 'loopback, linklocal, uniquelocal')
  app.use(legacyPrefix, requestContext, securityHeaders(setting('COOKIE_SECURE') === '1', serveStatic))
  if (serveStatic) configureStaticFrontend(app)
  app.useBodyParser('json', { limit: '2mb' })
  app.setGlobalPrefix('api')
  app.enableShutdownHooks()
  try {
    await app.listen(port, host)
  } catch (error) {
    await app.get(Database).pool.end()
    throw error
  }
}

void bootstrap().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao iniciar a API.'); process.exitCode = 1 })
