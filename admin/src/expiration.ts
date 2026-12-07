import { civilTimeFields as expirationFields, civilTimeInstant as expirationInstant } from '../../shared/eventTime'

export { expirationFields, expirationInstant }

export function expirationLabel(instant: number, timeZone: string) {
  let fields
  try { fields = expirationFields(instant, timeZone) }
  catch { fields = expirationFields(instant, 'UTC') }
  const { date, time } = fields
  return `${date.split('-').reverse().join('/')} ${time}`
}

export function readExpiration(fields: FormData, initial?: { instant: number; timeZone: string }) {
  const date = String(fields.get('expiryDate') ?? '')
  const time = String(fields.get('expiryTime') ?? '')
  const timeZone = String(fields.get('expiryZone') ?? '')
  if (initial && timeZone === initial.timeZone) {
    const current = expirationFields(initial.instant, timeZone)
    if (date === current.date && time === current.time) return new Date(initial.instant).toISOString()
  }
  const iso = expirationInstant(date, time, timeZone)
  if (Date.parse(iso) <= Date.now()) throw new Error('Escolha uma expiração futura.')
  return iso
}
