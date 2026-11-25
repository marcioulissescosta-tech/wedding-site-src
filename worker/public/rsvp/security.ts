export function createToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function tokenHash(token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const encoder = new TextEncoder()

export function createShortCode(): string {
  let code = ''
  while (code.length < 8) {
    for (const byte of crypto.getRandomValues(new Uint8Array(8))) {
      if (byte < 252) code += alphabet[byte % 36]
      if (code.length === 8) break
    }
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

export function normalizeShortCode(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 32) return
  const input = value.trim()
  if (/^[a-z0-9]{4}-?[a-z0-9]{4}$/i.test(input)) return input.replace('-', '').toUpperCase()
}

export function invitePepper(value: string | undefined): string | undefined {
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined
}

export async function inviteHmac(pepper: string, purpose: string, value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const hash = await crypto.subtle.sign('HMAC', key, encoder.encode(`${purpose}\n${value}`))
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}
