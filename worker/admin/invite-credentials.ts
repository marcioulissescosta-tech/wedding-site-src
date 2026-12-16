import { normalizeShortCode } from '../public/rsvp/security'
import { isInvitationToken } from '../../shared/rsvp'

const encoder = new TextEncoder()
const aad = (id: string, hash: string) => encoder.encode(JSON.stringify(['wedding-invite-v1', id, hash]))
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
const bytesFromHex = (value: string) => Uint8Array.from(value.match(/../g) ?? [], pair => parseInt(pair, 16))

export async function invitationShareKey(secret?: string) {
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) return
  return crypto.subtle.importKey('raw', bytesFromHex(secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function sealInvitation(key: CryptoKey, id: string, hash: string, token: string, code: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(id, hash) }, key,
    encoder.encode(JSON.stringify({ token, code })))
  return `v1.${hex(iv)}.${hex(new Uint8Array(bytes))}`
}

export async function openInvitation(key: CryptoKey, id: string, hash: string, sealed: string) {
  const match = /^v1\.([a-f0-9]{24})\.([a-f0-9]{32,512})$/.exec(sealed)
  if (!match) throw new Error('Invalid credential envelope')
  const bytes = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: bytesFromHex(match[1]), additionalData: aad(id, hash),
  }, key, bytesFromHex(match[2]))
  const { token, code } = JSON.parse(new TextDecoder().decode(bytes)) as { token: string; code: string }
  if (typeof token !== 'string' || !isInvitationToken(token) || typeof code !== 'string' || !normalizeShortCode(code)) {
    throw new Error('Invalid credential payload')
  }
  return { token, code }
}
