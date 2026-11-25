import type { PixPublic } from '../../shared/gifts'
import { tokenHash } from '../public/rsvp/security.ts'
import { loopback } from './storage.ts'

export interface PixBindings {
  GIFTS_PIX_LIVE_ENABLED?: string
  GIFTS_PIX_BENEFICIARY_SHA256?: string
  GIFTS_PIX_BANK_HOSTS?: string
}

export interface PixMaterial {
  kind: PixPublic['kind']
  receiver: string
  payload: string
  bankUrl: string | null
}

export function pixChecksum(value: string): string {
  let crc = 0xffff
  for (const byte of new TextEncoder().encode(value)) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

function tags(value: string) {
  const fields = new Map<string, string>()
  for (let offset = 0; offset < value.length;) {
    const id = value.slice(offset, offset + 2)
    const size = value.slice(offset + 2, offset + 4)
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(size) || size === '00' || fields.has(id)) return
    const end = offset + 4 + Number(size)
    if (end > value.length) return
    fields.set(id, value.slice(offset + 4, end))
    offset = end
  }
  return fields
}

const label = (value: string, max: number) => value.trim() === value && value.length <= max
  && /^[A-Za-z0-9 .'-]+$/.test(value) && /[A-Za-z0-9]/.test(value)

// Fixed-amount static BR Code profile. Dynamic locations need PSP verification.
export function parsePixEmv(payload: string) {
  if (payload.length > 512 || !/^[ -~]+$/.test(payload) || !payload.startsWith('000201')
    || !/6304[A-F0-9]{4}$/.test(payload) || pixChecksum(payload.slice(0, -4)) !== payload.slice(-4)) return
  const top = tags(payload)
  if (!top || top.get('63') !== payload.slice(-4) || top.get('53') !== '986' || top.get('58') !== 'BR'
    || !/^\d{4}$/.test(top.get('52') ?? '') || (top.has('01') && top.get('01') !== '11')) return
  const accountIds = [...top.keys()].filter(id => Number(id) >= 2 && Number(id) <= 51)
  if (accountIds.length !== 1 || Number(accountIds[0]) < 26) return
  const account = tags(top.get(accountIds[0])!)
  const key = account?.get('01') ?? ''
  if (account?.get('00')?.toLowerCase() !== 'br.gov.bcb.pix' || !key || key.length > 77
    || !/^[a-zA-Z0-9@.+_-]+$/.test(key) || [...account.keys()].some(id => !['00', '01', '02'].includes(id))) return
  const amount = /^(0|[1-9]\d{0,7})\.(\d{2})$/.exec(top.get('54') ?? '')
  const receiver = top.get('59') ?? ''
  const city = top.get('60') ?? ''
  const extra = tags(top.get('62') ?? '')
  if (!amount || !label(receiver, 25) || !label(city, 15) || !/^(\*\*\*|[A-Za-z0-9]{1,25})$/.test(extra?.get('05') ?? '')) return
  const cents = Number(amount[1]) * 100 + Number(amount[2])
  if (cents > 0) return { cents, receiver, key }
}

export const simulationReceiver = 'RECEBEDOR FICTICIO'
export const simulationCode = (gift: string, cents: number, sample: string) =>
  `SIMULACAO - NAO REALIZAR PAGAMENTO | ${gift} | BRL ${cents} centavos | ${sample}`

export function allowedBankUrl(value: string, configured: string | undefined) {
  try {
    const url = new URL(value)
    const hosts = configured?.split(',').map(host => host.trim().toLowerCase())
    return url.href === value && url.protocol === 'https:' && !url.username && !url.password && !url.port
      && !url.search && !url.hash && /^\/[A-Za-z0-9/_-]+$/.test(url.pathname)
      && hosts?.includes(url.hostname) ? url.href : undefined
  } catch { return }
}

export function livePix(url: URL, env: PixBindings) {
  return url.protocol === 'https:' && env.GIFTS_PIX_LIVE_ENABLED === 'true'
}

export async function verifyPix(material: PixMaterial, gift: string, cents: number, url: URL, env: PixBindings) {
  if (material.kind === 'SIMULATION') {
    const prefix = simulationCode(gift, cents, '')
    return loopback(url) && material.bankUrl === null && material.receiver === simulationReceiver
      && material.payload.startsWith(prefix) && /^DEMO-[A-Z0-9-]{1,40}$/.test(material.payload.slice(prefix.length))
  }
  if (!livePix(url, env)) return false
  const parsed = parsePixEmv(material.payload)
  if (!parsed || parsed.cents !== cents || parsed.receiver !== material.receiver
    || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(parsed.key)
    || await tokenHash(parsed.key) !== env.GIFTS_PIX_BENEFICIARY_SHA256) return false
  // The allowlist alone cannot attest to URL/payload correspondence or redirects.
  if (material.kind === 'BANK_LINK_WITH_VERIFIABLE_QR') return false
  return material.kind === 'EMV' && material.bankUrl === null
}

export function pixFingerprint(material: PixMaterial, event: string, gift: string, cents: number) {
  return tokenHash(JSON.stringify([event, gift, cents, 'BRL', material.kind, material.receiver, material.payload, material.bankUrl]))
}
