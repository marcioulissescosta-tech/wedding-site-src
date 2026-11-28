import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DemoControl } from './demo/supervisor.ts'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const localRoot = resolve('.wrangler')
const root = join(localRoot, 'demo')
const state = join(root, 'state')
const lease = join(root, 'lease.json')
const control = join(root, 'control.json')
const action = process.argv[2]
const flags = new Set(process.argv.slice(3))

for (const key of Object.keys(process.env)) {
  if (/^(?:CLOUDFLARE_|CF_API_|WRANGLER_(?:ACCOUNT_ID|API_TOKEN))/i.test(key)) delete process.env[key]
}
delete process.env.RSVP_TEST_STATE
Object.assign(process.env, { WRANGLER_SEND_METRICS: 'false', NO_UPDATE_NOTIFIER: '1',
  X_LOCAL_OBSERVABILITY: 'false', X_LOCAL_EXPLORER: 'false', npm_config_audit: 'false', npm_config_fund: 'false',
  NO_PROXY: [process.env.NO_PROXY, '127.0.0.1', 'localhost'].filter(Boolean).join(',') })

function safeDirectory(path: string) {
  if (!existsSync(path)) mkdirSync(path)
  const entry = lstatSync(path)
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('O diretório da demonstração precisa ser local e não pode ser um atalho.')
}

function init() {
  for (const path of [localRoot, root, state]) safeDirectory(path)
  for (const path of ['v3', 'v3/d1', 'v3/r2']) {
    const target = join(state, path)
    if (existsSync(target)) safeDirectory(target)
  }
}

function runNpm(...args: string[]) {
  const npm = process.env.npm_execpath
  if (!npm || !existsSync(npm)) throw new Error('Execute este comando por npm.cmd run (Windows) ou npm run.')
  execFileSync(process.execPath, [npm, ...args], { stdio: 'inherit' })
}

function verifyTools() {
  const [major, minor, patch] = process.versions.node.split('.').map(Number)
  const npmMajor = Number(/^npm\/(\d+)/.exec(process.env.npm_config_user_agent ?? '')?.[1])
  if (major !== 24 || minor < 13 || (minor === 13 && patch < 1) || !(npmMajor >= 11))
    throw new Error('A demonstração requer Node >=24.13.1 <25 e npm >=11.')
}

function installIfNeeded() {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }
  const current = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).every(([name, version]) => {
    const file = join('node_modules', name, 'package.json')
    return existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).version === version
  })
  if (current) console.log('Dependências instaladas nas versões do lockfile.')
  else runNpm('ci', '--no-audit', '--no-fund')
}

async function exclusive(task: () => Promise<void>) {
  init()
  try { writeFileSync(lease, JSON.stringify({ pid: process.pid }), { flag: 'wx', mode: 0o600 }) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new Error('Há um controle local registrado. Execute npm.cmd run demo:stop antes de tentar novamente.', { cause: error })
    throw error
  }
  try { await task() } finally { unlinkSync(lease) }
}

function localOrigin(value: string) {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value)) throw new Error('Endereço de controle fora do loopback.')
  return new URL(value).origin
}

function readControl(): DemoControl {
  init()
  if (!existsSync(control) || !existsSync(lease)) throw new Error('A demonstração está parada ou ainda inicializando.')
  const values = JSON.parse(readFileSync(control, 'utf8')) as DemoControl
  if (!/^[0-9a-f]{64}$/.test(values.key)) throw new Error('Controle local inválido.')
  return { portal: localOrigin(values.portal), site: localOrigin(values.site), admin: localOrigin(values.admin), key: values.key }
}

async function requestControl(route: string, method: 'POST' | 'GET') {
  const local = readControl()
  const response = await fetch(local.portal + route, {
    method, headers: { 'X-Demo-Control': local.key }, redirect: 'error', signal: AbortSignal.timeout(35_000),
  }).catch(cause => { throw new Error('Controle indisponível. Confira o terminal original ou execute npm.cmd run demo:stop.', { cause }) })
  if (!response.ok) throw new Error('O controle local não conseguiu concluir o comando.')
  return { local, response }
}

function readLease() {
  try { return readFileSync(lease, 'utf8') }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

function releaseStaleControl(snapshot: string) {
  const { pid } = JSON.parse(snapshot) as { pid: number }
  if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('Não foi possível validar o processo do controle antigo.')
  try { process.kill(pid, 0); return false }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error }
  if (readLease() !== snapshot) throw new Error('O controle mudou durante a recuperação. Tente novamente.')
  try { unlinkSync(control) } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  unlinkSync(lease)
  console.log('Controle antigo liberado. O banco e os objetos permanecem preservados.')
  return true
}

async function waitForStop() {
  const limit = Date.now() + 30_000
  while (existsSync(lease) && Date.now() < limit) await new Promise(resolve => setTimeout(resolve, 200))
  if (existsSync(lease)) throw new Error('O encerramento ainda não terminou. Confira o terminal original.')
}

async function stop() {
  init()
  const snapshot = readLease()
  if (snapshot === undefined) {
    console.log('A demonstração já está parada. Estado preservado.')
    return
  }
  if (releaseStaleControl(snapshot)) return
  try {
    await requestControl('/stop', 'POST')
    await waitForStop()
  } catch (cause) {
    const current = readLease()
    if (current === snapshot) {
      if (releaseStaleControl(snapshot)) return
      throw new Error('O processo da demonstração ainda está ativo. Verifique se está inicializando ou use Ctrl+C no terminal original.', { cause })
    }
    if (current !== undefined) throw new Error('Outra execução assumiu o controle local. Confira o terminal antes de tentar novamente.', { cause })
  }
  console.log('Demonstração encerrada. Estado preservado.')
}

async function start() {
  await exclusive(async () => {
    verifyTools()
    installIfNeeded()
    const { prepareDemo, checkBrowser } = await import('./demo/runtime.ts')
    checkBrowser()
    console.log('Preparando os Workers e a massa da demonstração em loopback…')
    await prepareDemo(state)
    await (await import('./demo/supervisor.ts')).serveDemo(state, join(root, 'build'), control, flags.has('--headless'))
  })
}

async function main() {
  switch (action) {
    case 'setup':
      await exclusive(async () => {
        verifyTools()
        installIfNeeded()
        const { checkBrowser, prepareDemo } = await import('./demo/runtime.ts')
        const seeded = await prepareDemo(state)
        checkBrowser()
        console.log(seeded ? 'Migrations e cenário fictício preparados.' : 'Migrations verificadas; alterações da demonstração preservadas.')
      })
      break
    case 'start': await start(); break
    case 'status': {
      const { local, response } = await requestControl('/status', 'GET')
      const values = await response.json() as Record<string, boolean>
      const checks = { public: 'Worker público', admin: 'Worker administrativo e Access sintético', d1: 'D1 e migrations 0001–0012',
        giftsR2: 'R2 de presentes', galleryR2: 'R2 de galeria', fakeAI: 'Adapter de IA fake disponível', shortCodes: 'Desafio local de código de convite' }
      for (const [name, label] of Object.entries(checks)) console.log(`${label} · ${values[name] ? 'OK' : 'Falhou'}`)
      if (!Object.keys(checks).every(name => values[name])) throw new Error('A demonstração precisa de atenção.')
      console.log(`Pronto para homologação local\nRoteiro ${local.portal}\nSite ${local.site}\nPainel ${local.admin}/resumo`)
      break
    }
    case 'stop': await stop(); break
    case 'restart':
      if (existsSync(lease)) await stop()
      await start()
      break
    case 'open':
      await requestControl('/open', 'POST')
      console.log('Janelas da demonstração abertas novamente.')
      break
    case 'reset':
      if (!flags.has('--confirm')) throw new Error('Pare a demonstração. Para substituir os cenários e suas alterações fictícias, use demo:reset -- --confirm.')
      await exclusive(async () => {
        verifyTools()
        installIfNeeded()
        const { checkSourceConfigs } = await import('./demo/runtime.ts')
        checkSourceConfigs()
        const { migrateLocal } = await import('./admin-local.ts')
        migrateLocal(state)
        await (await import('./demo/fixtures.ts')).resetDemo(state)
        console.log('Cenário fictício recriado. Os atalhos antigos perderam validade.')
      })
      break
    case 'recover': {
      if (!flags.has('--confirm')) throw new Error('Confira se o terminal antigo terminou. Use demo:recover -- --confirm para liberar somente o controle.')
      init()
      const snapshot = readLease()
      if (snapshot === undefined) { console.log('O controle local já está livre.'); break }
      if (!releaseStaleControl(snapshot)) throw new Error('O processo registrado ainda existe. Encerre-o pelo terminal original.')
      break
    }
    case 'smoke': {
      verifyTools()
      installIfNeeded()
      safeDirectory(localRoot)
      const scratch = mkdtempSync(join(localRoot, 'demo-smoke-'))
      await (await import('./demo/smoke.ts')).smoke(scratch, flags.has('--headed'))
      break
    }
    case 'full-test':
      runNpm('run', 'test')
      runNpm('run', 'test:admin')
      break
    default: throw new Error('Comando de demonstração desconhecido.')
  }
}

void main().catch(error => {
  const nested = error as NodeJS.ErrnoException
  const message = 'status' in nested && typeof nested.status === 'number' ? `O subprocesso encerrou com código ${nested.status}.` : nested.message
  console.error(message)
  process.exitCode = 1
})
