import type { ExportRow } from './repository'

function cell(value: string) {
  // Neutralize spreadsheet formulas including leading whitespace and full-width variants.
  const formula = /^[\t\r\n]/.test(value) || /^[=+\-@]/.test(value.trimStart().normalize('NFKC'))
  return `"${(formula ? "'" + value : value).replace(/"/g, '""')}"`
}

export function rsvpCsv(rows: ExportRow[]): string {
  const header = ['Grupo', 'Código do participante', 'Nome', 'Tipo', 'Resposta']
  const records = rows.map(row => [row.groupName, row.guestId, row.name ?? '', row.type, row.status])
  return '\uFEFF' + [header, ...records].map(record => record.map(cell).join(',')).join('\r\n') + '\r\n'
}
