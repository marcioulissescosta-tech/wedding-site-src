import { GALLERY_IMAGE_BYTES, GALLERY_IMAGE_RATIO, GALLERY_IMAGE_SIDE } from '../../shared/gallery'
import { GUEST_PHOTO_SOURCE_BYTES } from '../../shared/guestPhotos'
import { checksum } from '../gifts/png'

const pngHeader = [137, 80, 78, 71, 13, 10, 26, 10]
const maxPixels = 8_000_000
const maxSide = 6000
const validSize = (w: number, h: number) => w > 0 && h > 0 && w <= maxSide && h <= maxSide
  && w * h <= maxPixels && w <= h * GALLERY_IMAGE_RATIO && h <= w * GALLERY_IMAGE_RATIO
const ascii = (a: Uint8Array, start: number, end: number) => String.fromCharCode(...a.subarray(start, end))

function join(parts: Uint8Array[]) {
  const data = new Uint8Array(parts.reduce((length, part) => length + part.length, 0))
  let from = 0
  for (const part of parts) { data.set(part, from); from += part.length }
  return data
}

function png(a: Uint8Array) {
  if (!pngHeader.every((byte, i) => a[i] === byte)) return
  const view = new DataView(a.buffer, a.byteOffset, a.byteLength)
  let width = 0, height = 0, image = false, endedData = false, count = 0
  const parts = [a.subarray(0, 8)]
  for (let at = 8; at + 12 <= a.length && ++count <= 4096;) {
    const size = view.getUint32(at), end = at + 12 + size
    const kind = ascii(a, at + 4, at + 8)
    if (end > a.length || view.getUint32(end - 4) !== checksum(a.subarray(at + 4, end - 4))) return
    if (kind === 'IHDR') {
      if (at !== 8 || size !== 13) return
      width = view.getUint32(at + 8)
      height = view.getUint32(at + 12)
      if (!validSize(width, height) || ![1, 2, 4, 8].includes(a[at + 16])) return
    } else if (!width || ['acTL', 'fcTL', 'fdAT'].includes(kind)) return
    if (kind === 'IDAT') {
      if (endedData) return
      image = true
    } else if (image) endedData = true
    if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(kind)) parts.push(a.subarray(at, end))
    else if (!/^[a-z][a-zA-Z]{3}$/.test(kind)) return
    if (kind === 'IEND') {
      if (size === 0 && end === a.length && image) return { width, height, data: join(parts).buffer }
      return
    }
    at = end
  }
}

function jpeg(a: Uint8Array) {
  if (a[0] !== 0xff || a[1] !== 0xd8) return
  const view = new DataView(a.buffer, a.byteOffset, a.byteLength)
  const parts = [a.subarray(0, 2)]
  let width = 0, height = 0, scans = 0, count = 0
  for (let at = 2; at + 1 < a.length && ++count <= 2048;) {
    const start = at
    if (a[at++] !== 255) return
    while (a[at] === 255) at++
    const marker = a[at++]
    if (marker === 0xd9) {
      if (at === a.length && scans && width) return { width, height, data: join([...parts, a.subarray(start, at)]).buffer }
      return
    }
    if (at + 2 > a.length) return
    const size = view.getUint16(at), end = at + size
    if (size < 2 || end > a.length) return
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (width || size < 8 || a[at + 2] !== 8 || ![1, 3, 4].includes(a[at + 7]) || size !== 8 + 3 * a[at + 7]) return
      width = view.getUint16(at + 5)
      height = view.getUint16(at + 3)
      if (!validSize(width, height)) return
    } else if (marker === 0xda) {
      if (!width || ++scans > 32) return
      at = end
      while (at + 1 < a.length) {
        if (a[at++] !== 255) continue
        const next = a[at]
        if (next === 0 || (next >= 0xd0 && next <= 0xd7)) { at++; continue }
        at--
        break
      }
      parts.push(a.subarray(start, at))
      continue
    } else if (marker < 0xe0 || marker > 0xef) {
      if (![0xc4, 0xdb, 0xdd, 0xfe].includes(marker)) return
    }
    // Strip EXIF, ICC, XMP, thumbnails and comments before passing bytes to the decoder.
    if (marker === 0xee ? size === 14 && ascii(a, at + 2, at + 7) === 'Adobe'
      : marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) parts.push(a.subarray(start, end))
    at = end
  }
}

function webp(a: Uint8Array) {
  if (a.length < 20 || ascii(a, 0, 4) !== 'RIFF' || ascii(a, 8, 12) !== 'WEBP') return
  const view = new DataView(a.buffer, a.byteOffset, a.byteLength)
  if (view.getUint32(4, true) !== a.length - 8) return
  const parts: Uint8Array[] = [a.slice(0, 12)]
  const seen = new Set<string>()
  const u24 = (at: number) => a[at] | a[at + 1] << 8 | a[at + 2] << 16
  let at = 12, width = 0, height = 0, canvasWidth = 0, canvasHeight = 0
  while (at + 8 <= a.length) {
    const kind = ascii(a, at, at + 4), size = view.getUint32(at + 4, true), data = at + 8
    const end = data + size + size % 2
    if (end > a.length || seen.has(kind) || (size % 2 && a[end - 1] !== 0)) return
    seen.add(kind)
    if (kind === 'VP8X') {
      if (at !== 12 || size !== 10 || (a[data] & 0xc3) || u24(data + 1)) return
      canvasWidth = 1 + u24(data + 4)
      canvasHeight = 1 + u24(data + 7)
      if (!validSize(canvasWidth, canvasHeight)) return
      const chunk = a.slice(at, end)
      chunk[8] &= 0x10 // Keep alpha, clear flags for stripped metadata.
      parts.push(chunk)
    } else if (kind === 'VP8 ' || kind === 'VP8L') {
      if (width) return
      if (kind === 'VP8 ') {
        if (size < 10 || (a[data] & 1) || a[data + 3] !== 0x9d || a[data + 4] !== 1 || a[data + 5] !== 0x2a) return
        width = view.getUint16(data + 6, true) & 0x3fff
        height = view.getUint16(data + 8, true) & 0x3fff
      } else {
        if (size < 5 || a[data] !== 0x2f) return
        const bits = view.getUint32(data + 1, true)
        if (bits >>> 29) return
        width = 1 + (bits & 0x3fff)
        height = 1 + ((bits >>> 14) & 0x3fff)
      }
      if (!validSize(width, height) || (canvasWidth && (width !== canvasWidth || height !== canvasHeight))) return
      parts.push(a.subarray(at, end))
    } else if (kind === 'ALPH') {
      if (width || !canvasWidth || !size) return
      parts.push(a.subarray(at, end))
    } else if (!['EXIF','XMP ','ICCP'].includes(kind)) return
    at = end
  }
  if (at !== a.length || !width) return
  const cleaned = join(parts)
  new DataView(cleaned.buffer).setUint32(4, cleaned.length - 8, true)
  return { width, height, data: cleaned.buffer }
}

export const imageTypes = { 'image/png': png, 'image/jpeg': jpeg, 'image/webp': webp }
export type GuestImageType = keyof typeof imageTypes
type Pixels = { width: number; height: number; data: Uint8ClampedArray }
export interface GuestCodecs {
  decode(type: GuestImageType, data: ArrayBuffer): Promise<Pixels>
  encode(image: Pixels): Promise<ArrayBuffer>
}

export async function guestPhotoBody(request: Request, keep: boolean, limit = GUEST_PHOTO_SOURCE_BYTES) {
  if (!request.body) return
  const lengthHeader = request.headers.get('content-length')
  const declared = lengthHeader === null ? null : Number(lengthHeader)
  if (declared !== null && (!Number.isSafeInteger(declared) || declared < 0 || declared > limit)) return 'too_large' as const
  const buffer = new Uint8Array(keep ? declared ?? GUEST_PHOTO_SOURCE_BYTES : 0)
  const reader = request.body.getReader()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; void reader.cancel().catch(() => undefined) }, 30_000)
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const end = total + value.length
      if (end > limit) { await reader.cancel(); return 'too_large' as const }
      if (declared !== null && end > declared) { await reader.cancel(); return }
      if (keep) buffer.set(value, total)
      total = end
    }
    if (!total || timedOut || (declared !== null && declared !== total)) return
    return { original: buffer.subarray(0, total), total }
  } finally { clearTimeout(timer); reader.releaseLock() }
}

export async function readGuestImage(request: Request, type: GuestImageType, codecs: GuestCodecs) {
  const read = await guestPhotoBody(request, true)
  if (!read || read === 'too_large') return read
  const inspected = imageTypes[type](read.original)
  if (!inspected) return
  try {
    const decoded = await codecs.decode(type, inspected.data)
    if (decoded.width !== inspected.width || decoded.height !== inspected.height || decoded.data.length !== decoded.width * decoded.height * 4) return
    let scale = Math.min(1, GALLERY_IMAGE_SIDE / Math.max(decoded.width, decoded.height))
    for (let attempt = 0; attempt < 5; attempt++, scale *= 0.75) {
      const width = Math.max(1, Math.floor(decoded.width * scale))
      const height = Math.max(1, Math.floor(decoded.height * scale))
      if (width > height * GALLERY_IMAGE_RATIO || height > width * GALLERY_IMAGE_RATIO) continue
      const data = new Uint8ClampedArray(width * height * 4)
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const from = (Math.floor(y * decoded.height / height) * decoded.width + Math.floor(x * decoded.width / width)) * 4
        const to = (y * width + x) * 4
        data[to] = decoded.data[from]
        data[to + 1] = decoded.data[from + 1]
        data[to + 2] = decoded.data[from + 2]
        data[to + 3] = decoded.data[from + 3]
      }
      const encoded = await codecs.encode({ width, height, data })
      if (encoded.byteLength <= GALLERY_IMAGE_BYTES) {
        const safe = png(new Uint8Array(encoded))
        if (safe && safe.width === width && safe.height === height) return { data: safe.data, width, height, sourceBytes: read.total }
      }
    }
  } catch { return }
}
