import { isOpaqueId } from '../../shared/rsvp'

export interface MuralBoundary { publishedAt: number; id: string }

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const nonceLength = 12

async function cursorKey(sessionHash: string) {
  const material = await crypto.subtle.digest('SHA-256', encoder.encode('mural-cursor-v1\n' + sessionHash))
  return crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sealMuralCursor({ publishedAt, id }: MuralBoundary, sessionHash: string) {
  const iv = crypto.getRandomValues(new Uint8Array(nonceLength))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cursorKey(sessionHash),
    encoder.encode(`${publishedAt}:${id}`))
  const bytes = new Uint8Array(nonceLength + ciphertext.byteLength)
  bytes.set(iv)
  bytes.set(new Uint8Array(ciphertext), nonceLength)
  return encode(bytes)
}

export async function openMuralCursor(cursor: string, sessionHash: string): Promise<MuralBoundary | undefined> {
  if (!/^[A-Za-z0-9_-]{88,108}$/.test(cursor)) return
  const key = await cursorKey(sessionHash)
  try {
    const bytes = Uint8Array.from(atob(cursor.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
    if (encode(bytes) !== cursor) return
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, nonceLength) }, key, bytes.slice(nonceLength))
    const [time, id, ...rest] = decoder.decode(plaintext).split(':')
    const publishedAt = Number(time)
    if (rest.length === 0 && /^\d{1,16}$/.test(time) && Number.isSafeInteger(publishedAt) && id && isOpaqueId(id))
      return { publishedAt, id }
  } catch {
    // Malformed ciphertext and tokens from another session are both invalid.
  }
}
