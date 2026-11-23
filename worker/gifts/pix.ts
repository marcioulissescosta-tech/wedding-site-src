import { isOpaqueId } from '../../shared/rsvp'

export function pixKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const key = value.trim().toLowerCase()
  if (isOpaqueId(key)) return key
}

export function pixLabel(value: unknown, maximum: number): string | undefined {
  if (typeof value !== 'string' || value.length > 100) return
  const label = value.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
  if (label.length >= 1 && label.length <= maximum && /^[A-Z0-9 .'-]+$/.test(label) && /[A-Z0-9]/.test(label)) return label
}

function tlv(id: string, value: string) {
  return id + String(new TextEncoder().encode(value).length).padStart(2, '0') + value
}

export function pixChecksum(value: string): string {
  let crc = 0xffff
  for (const byte of new TextEncoder().encode(value)) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function pixCode(key: string, receiver: string, city: string, cents: number): string {
  const amount = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
  const data = tlv('00', '01') + tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', key)) + tlv('52', '0000')
    + tlv('53', '986') + tlv('54', amount) + tlv('58', 'BR') + tlv('59', receiver) + tlv('60', city)
    + tlv('62', tlv('05', '***')) + '6304'
  return data + pixChecksum(data)
}
