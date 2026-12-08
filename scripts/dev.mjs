// Ambiente local completo: compila a API, aplica as migrações, prepara o administrador inicial e sobe API + interface.
// Requer um PostgreSQL acessível e o arquivo .env.local (veja .env.example).
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const envFile = '.env.local'

function fail(message) {
  console.error(`\n[hammer-one] ${message}\n`)
  process.exit(1)
}

if (!existsSync(envFile) && existsSync('.env.pilot')) fail('Renomeie o arquivo .env.pilot para .env.local; o nome antigo deixou de ser lido.')

if (!existsSync(envFile)) {
  fail(`Arquivo ${envFile} não encontrado. Copie .env.example para ${envFile}, informe a URL do PostgreSQL ` +
    'em HAMMER_DATABASE_URL (e HAMMER_ADMIN_PASSWORD se o banco ainda não tiver administrador). Depois rode npm run dev novamente.')
}
const settings = Object.fromEntries(readFileSync(envFile, 'utf8').split(/\r?\n/)
  .map(line => /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)).filter(Boolean).map(([, key, value]) => [key, value.replace(/^['"]|['"]$/g, '')]))
if (!settings.HAMMER_DATABASE_URL) fail(`Informe HAMMER_DATABASE_URL em ${envFile}.`)

const children = new Set()
function start(script, { wait = false } = {}) {
  // Os nomes de script são fixos neste arquivo; o comando inteiro vai como texto para o shell (exigido pelo npm.cmd no Windows).
  const child = spawn(`npm run ${script}`, { stdio: 'inherit', shell: true })
  children.add(child)
  return new Promise((resolve, reject) => {
    child.on('exit', code => {
      children.delete(child)
      if (!wait) { stop(code ?? 0); return }
      if (code === 0) resolve()
      else reject(new Error(`npm run ${script} terminou com código ${code}.`))
    })
  })
}

function stop(code = 0) {
  for (const child of children) child.kill()
  process.exit(code)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

try {
  for (const step of ['api:build', 'api:migrate', 'api:seed']) await start(step, { wait: true })
} catch (error) {
  fail(`${error.message} Confira se o PostgreSQL de ${envFile} está acessível.`)
}
void start('api:start')
void start('dev:web')
