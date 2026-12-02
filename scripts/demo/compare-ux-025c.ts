import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const [publicDirectory, adminDirectory, ...selection] = process.argv.slice(2)
if (!publicDirectory || !adminDirectory) throw new Error('Informe os diretórios dos protótipos público e administrativo originais.')

const refs = {
  P: [join(resolve(publicDirectory), 'Prototipo-Publico-UX-002D-v02.html'), '7a95bb3ef2a3f6d8989fece5127b52fb4ca4b0095577611bce2100f670bba05b'],
  A: [join(resolve(adminDirectory), '01-Playlist-e-Dress-code-v02.html'), 'ee07221330d56c1e3fc6b32bfe13b41894f31612376630b8cb394cfed49d2490'],
  B: [join(resolve(adminDirectory), '02-Convidados-e-Galeria-v03.html'), 'd189ac024bca43c0a46c0316bf7403ec276b1b619fe8363100ee74f57faf6115'],
  C: [join(resolve(adminDirectory), '03-Presentes-e-Mural-v03.html'), '846cf46708ecc7ca25bfb2432000fb526fcb0ccbb8708cbe8d49bba9f3c30510'],
  D: [join(resolve(publicDirectory), 'Prototipo-Admin-Capa-Home-v01.html'), 'a634ec8dd31065b508acb6a3466d4bdcfbca62b4e00c9f7d8feea3809dcb22f3'],
} as const
for (const [file, expected] of Object.values(refs)) {
  if (createHash('sha256').update(await readFile(file)).digest('hex') !== expected) throw new Error('Hash divergente: ' + file)
}

const root = resolve('.wrangler/handoff-025c')
await mkdir(root, { recursive: true })
const run = await mkdtemp(join(root, 'visual-'))
const evidence = join(run, 'evidencias')
await mkdir(evidence)
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const head = git('rev-parse', 'HEAD')
if (git('status', '--porcelain')) throw new Error('As capturas devem corresponder a um HEAD limpo.')
const started = new Date()
const pub = resolve(publicDirectory)
type Job = [id: string, script: string, routes: string, reference: string, args: string[]]
const jobs: Job[] = [
  ['home', '025a', '/', 'P #home', [pub, 'depois']],
  ['historia', '025a-story', '/historia', 'P #historia', [pub, 'depois']],
  ['evento', '025a-event', '/evento, /hospedagem', 'P #evento', [pub, 'depois']],
  ['presentes', '025a-gifts', '/presentes', 'P #presentes', [pub, 'depois']],
  ['mural', '025a-mural', '/mural', 'P #mural', [pub, 'depois']],
  ['privacidade', '025a-privacy', '/privacidade', 'P #privacidade', [pub, 'depois']],
  ['convite-rsvp', '022', '/convite, /rsvp', 'P #convite/#rsvp', [pub, 'depois', join(run, '022')]],
  ['galeria-envio', '023', '/galeria, /enviar-fotos', 'P #galeria/#enviar-fotos', [pub, 'depois', join(run, '023')]],
  ['moldura-publica', 'public-shell', 'Dez rotas públicas', 'React integrado', []],
  ['admin-moldura-resumo', '024a', 'Seis rotas administrativas', 'B', [refs.B[0], 'depois', join(run, '024a')]],
  ['admin-conteudo', '024b', 'Admin /conteudo', 'A e D', [refs.A[0], refs.D[0], 'depois', join(run, '024b'), '--auditoria']],
  ['admin-convidados', '024c', 'Admin /convidados', 'B e adendo 024C', [refs.B[0], 'depois', join(run, '024c')]],
  ['admin-presentes', '024d', 'Admin /presentes', 'C', [refs.C[0], 'depois', join(run, '024d')]],
  ['admin-mural', '024e', 'Admin /mural', 'C e P #mural', [refs.C[0], 'depois', join(run, '024e')]],
  ['admin-galeria', '024f', 'Admin /galeria', 'B', [refs.B[0], 'depois', join(run, '024f'), '--auditoria']],
]

const chosen = selection.length ? jobs.filter(([id]) => selection.includes(id)) : jobs
if (!chosen.length || selection.some(id => !jobs.some(job => job[0] === id))) throw new Error('Área de comparação desconhecida.')
const execute = promisify(execFile)
const results = new Map<string, { pngs: string[]; reports: string[] }>()
const errors = new Set<string>()

async function compare([id, script, , , args]: Job) {
  try {
    const name = script === 'public-shell' ? 'compare-public-shell' : 'compare-ux-' + script
    const { stdout } = await execute(process.execPath, ['scripts/demo/' + name + '.ts', ...args], {
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', UX_025C_AUDIT: '1' }, timeout: 420_000,
    })
    const printed = stdout.match(/^(?:Capturas geradas|Comparações disponíveis) em (.+)$/m)?.[1].trim()
    if (!printed) throw new Error('O comparador não informou o diretório de saída.')
    const output = resolve(printed)
    const files = await readdir(output, { withFileTypes: true })
    const pngs = files.filter(file => file.isFile() && file.name.endsWith('.png')).map(file => file.name).sort()
    const reports = files.filter(file => file.isFile() && /^(manifesto|medicoes|divergencias)\.md$/.test(file.name)).map(file => file.name)
    for (const size of ['320x780', '390x844', '768x1024', '1440x900']) {
      if (!pngs.some(name => name.includes(size))) throw new Error('Falta viewport ' + size)
    }
    const destination = join(evidence, id)
    await mkdir(destination)
    for (const file of [...pngs, ...reports]) await copyFile(join(output, file), join(destination, file))
    results.set(id, { pngs, reports })
    console.log(id + ' · ' + pngs.length + ' PNGs' + (reports.includes('divergencias.md') ? ' · FAIL em medições visuais' : ''))
  } catch (error) {
    errors.add(id)
    console.error(id + ' · falha no comparador', error instanceof Error ? error.message : error)
  }
}

for (let index = 0; index < chosen.length; index += 3) await Promise.all(chosen.slice(index, index + 3).map(compare))
if (git('rev-parse', 'HEAD') !== head || git('status', '--porcelain')) throw new Error('O checkout mudou durante as capturas.')
const references = Object.entries(refs).map(([key, [file, sha]]) => '- ' + key + ' · ' + file.split(/[\\/]/).at(-1) + ' · SHA-256 ' + sha)
const index = chosen.flatMap(([id, , routes, reference]) => {
  const result = results.get(id)
  if (!result) return ['## ' + id, '', routes + ' · BLOCKED — captura integrada indisponível.', '']
  return ['## ' + id, '', routes + ' · ' + reference + '. Fixture equivalente por comparador, D1/R2 local.',
    ...(result.reports.includes('divergencias.md') ? ['**FAIL** nas medições listadas em divergencias.md. Todos os pares foram preservados.'] : []),
    'As classificações de cada estado estão no relatório consolidado. Os pares aguardam revisão. Capturas apenas React preservam os limites de referência registrados.',
    '', ...result.reports.map(file => '- [' + file + '](' + id + '/' + file + ')'),
    ...result.pngs.map(file => '- [' + file + '](' + id + '/' + file + ')'), '']
})
await writeFile(join(evidence, 'indice.md'), '# Índice de imagens\n\n' + index.join('\n'))
await writeFile(join(evidence, 'manifesto.md'), [
  '# HANDOFF-025C — Evidências visuais integradas', '', '- HEAD ' + head, '- UTC ' + started.toISOString(),
  '- Chromium Playwright. Viewports 320×780, 390×844, 768×1024 e 1440×900.',
  '- Estados sintéticos isolados por comparador. Imagens geradas no HEAD acima.',
  ...references, '', 'Veja o [índice por rota e estado](indice.md).', '',
].join('\n'))
console.log('Evidências consolidadas em ' + evidence)
if (errors.size || [...results.values()].some(result => result.reports.includes('divergencias.md'))) process.exitCode = 1
