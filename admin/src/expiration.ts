import { toUtcMilliseconds } from '../../worker/public/rsvp/time'

const HOUR = 3_600_000

function formatter(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
}

function civilParts(format: Intl.DateTimeFormat, instant: number) {
  const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]))
  return { date: `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, second: parts.second }
}

export function expirationFields(instant: number, timeZone: string) {
  return civilParts(formatter(timeZone), instant)
}

export function expirationLabel(instant: number, timeZone: string) {
  let fields
  try { fields = expirationFields(instant, timeZone) }
  catch { fields = expirationFields(instant, 'UTC') }
  const { date, time } = fields
  return `${date.split('-').reverse().join('/')} ${time}`
}

export function expirationInstant(date: string, time: string, timeZone: string) {
  let wall: number
  try { wall = toUtcMilliseconds(`${date}T${time}:00Z`) }
  catch { throw new Error('Informe uma data válida e um horário com horas e minutos.') }
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(timeZone)) throw new Error('Escolha um fuso IANA válido.')
  let format: Intl.DateTimeFormat
  try { format = formatter(timeZone) }
  catch { throw new Error('Escolha um fuso IANA válido.') }

  // Sample the offsets on both sides of any nearby transition, then round-trip each candidate.
  const offsets = new Set<number>()
  for (let step = -36; step <= 36; step += 6) {
    const sample = wall + step * HOUR
    const civil = civilParts(format, sample)
    offsets.add(toUtcMilliseconds(`${civil.date}T${civil.time}:${civil.second}Z`) - sample)
  }
  const matches = [...offsets].map(offset => wall - offset).filter(instant => {
    const civil = civilParts(format, instant)
    return civil.date === date && civil.time === time && civil.second === '00'
  })
  if (!matches.length) throw new Error('Esse horário não existe no fuso escolhido. Selecione outro horário.')
  if (matches.length > 1) throw new Error('Esse horário ocorre duas vezes no fuso escolhido. Selecione outro horário ou use UTC.')
  return new Date(matches[0]).toISOString()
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
