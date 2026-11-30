import { RSVP_TABLE_COLUMNS } from '../../shared/admin'
import type { ExportRow } from './repository'

const labels = { CONFIRMED: 'Confirmado', PENDING: 'Pendente', DECLINED: 'Não irá' }

function escapeText(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function rsvpTable(rows: ExportRow[]) {
  const contents = rows.map(row => `<tr>
    <td data-label="${RSVP_TABLE_COLUMNS[0]}">${escapeText(row.name ?? 'Acompanhante sem nome')}</td>
    <td data-label="${RSVP_TABLE_COLUMNS[1]}">${escapeText(row.groupName)}</td>
    <td data-label="${RSVP_TABLE_COLUMNS[2]}">${row.type === 'REGISTERED' ? 'Nominal' : 'Acompanhante'}</td>
    <td data-label="${RSVP_TABLE_COLUMNS[3]}"><span class="status ${row.status.toLowerCase()}">${labels[row.status]}</span></td>
  </tr>`).join('')
  return `<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>RSVP individual — participantes</title>
<style>
  * { box-sizing: border-box }
  body { margin: 0; background: #f5f7f9; color: #15283c; font: 15px/1.45 system-ui, sans-serif }
  main { max-width: 1330px; margin: auto; padding: 24px 15px }
  article { background: white; border: 1px solid #dce4e9; border-radius: 12px; overflow: hidden }
  header { padding: 19px 20px; border-bottom: 1px solid #dce4e9 }
  h1 { margin: 0; font-size: 19px }
  p { color: #586c7c; font-size: 13px }
  table { width: 100%; border-collapse: collapse; overflow-wrap: anywhere }
  th, td { padding: 14px 17px; border-bottom: 1px solid #e4eaee; text-align: left; vertical-align: middle }
  th { color: #607184; background: #f9fbfc; font-size: 12px; text-transform: uppercase }
  .status { display: inline-block; border-radius: 30px; padding: 4px 10px; font-size: 12px; font-weight: 700 }
  .confirmed { background: #dff1e7; color: #12634c }
  .pending { background: #fff1d2; color: #825b19 }
  .declined { background: #e9eef1; color: #506474 }
  @media screen and (max-width: 540px) {
    thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden }
    tbody, tr { display: block }
    tr { padding: 11px 15px; border-bottom: 1px solid #dce4e9 }
    td { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border: 0; text-align: right }
    td::before { content: attr(data-label); min-width: 70px; text-align: left; color: #586c7c; font-size: 12px; font-weight: 700 }
  }
  @media print {
    body { background: white }
    main { padding: 0 }
    article { overflow: visible }
    tr { break-inside: avoid }
    .status { print-color-adjust: exact }
  }
</style>
<main><article>
  <header><h1>RSVP individual — participantes</h1><p>Total de participantes: ${rows.length}</p></header>
  <table>
    <thead><tr>${RSVP_TABLE_COLUMNS.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${contents}</tbody>
  </table>
</article></main>
</html>`
}
