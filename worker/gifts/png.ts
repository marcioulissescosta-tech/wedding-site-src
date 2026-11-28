import { IMAGE_MAX_BYTES, IMAGE_MAX_SIDE } from '../../shared/gifts'

const signature = [137, 80, 78, 71, 13, 10, 26, 10]
const crcTable = Array.from({ length: 256 }, (_, byte) => {
  let entry = byte
  for (let i = 0; i < 8; i++) entry = (entry >>> 1) ^ (entry & 1 ? 0xedb88320 : 0)
  return entry >>> 0
})

export function checksum(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}

async function bytesOf(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) { await reader.cancel(); return }
      chunks.push(value)
    }
    return join(chunks, length)
  } finally { reader.releaseLock() }
}

function join(parts: Uint8Array[], length: number) {
  const output = new Uint8Array(length)
  let from = 0
  for (const part of parts) { output.set(part, from); from += part.length }
  return output
}

export async function normalizedPng(request: Request, { bytes = IMAGE_MAX_BYTES, side = IMAGE_MAX_SIDE, ratio = IMAGE_MAX_SIDE } = {}) {
  if (request.headers.get('content-type') !== 'image/png' || !request.body
    || Number(request.headers.get('content-length')) > bytes) return
  try {
    const original = await bytesOf(request.body, bytes)
    if (!original || !signature.every((byte, index) => original[index] === byte)) return
    const compressed: Uint8Array[] = []
    const allowed: Uint8Array[] = [original.subarray(0, 8)]
    const view = new DataView(original.buffer)
    let width = 0, height = 0, stride = 0, at = 8, ended = false, gapAfterData = false
    while (at + 12 <= original.length) {
      const length = view.getUint32(at)
      const end = at + length + 12
      if (end > original.length) return
      const kind = String.fromCharCode(...original.subarray(at + 4, at + 8))
      if (view.getUint32(end - 4) !== checksum(original.subarray(at + 4, end - 4))) return
      const data = original.subarray(at + 8, end - 4)
      if (kind === 'IHDR') {
        if (at !== 8 || length !== 13) return
        width = view.getUint32(at + 8)
        height = view.getUint32(at + 12)
        if (width < 1 || width > side || height < 1 || height > side || width > height * ratio || height > width * ratio || data[8] !== 8
          || ![2, 6].includes(data[9]) || data[10] || data[11] || data[12]) return
        stride = 1 + width * (data[9] === 2 ? 3 : 4)
      } else if (!stride) return
      else if (kind === 'IDAT') {
        if (gapAfterData) return
        compressed.push(data)
      } else if (kind === 'IEND') {
        if (length || end !== original.length || !compressed.length) return
        ended = true
      } else {
        // Drop all metadata. Reject unsupported critical chunks and animated PNG.
        if (!/^[a-z][a-zA-Z]{3}$/.test(kind) || ['acTL', 'fcTL', 'fdAT', 'tRNS'].includes(kind)) return
        gapAfterData ||= compressed.length > 0
        at = end
        continue
      }
      allowed.push(original.subarray(at, end))
      at = end
      if (ended) break
    }
    if (!ended) return
    const compressedBytes = join(compressed, compressed.reduce((sum, chunk) => sum + chunk.length, 0))
    const decoded = await bytesOf(new Blob([compressedBytes]).stream().pipeThrough(new DecompressionStream('deflate')), stride * height)
    if (!decoded || decoded.length !== stride * height) return
    for (let row = 0; row < height; row++) if (decoded[row * stride] > 4) return
    const safe = join(allowed, allowed.reduce((sum, chunk) => sum + chunk.length, 0))
    return { width, height, data: safe.buffer }
  } catch { return }
}
