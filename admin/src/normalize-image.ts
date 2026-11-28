import { GALLERY_IMAGE_BYTES, GALLERY_IMAGE_RATIO, GALLERY_IMAGE_SIDE, GALLERY_SOURCE_BYTES } from '../../shared/gallery'

async function compatiblePng(file: File) {
  if (file.type !== 'image/png' || file.size < 33 || file.size > GALLERY_IMAGE_BYTES) return false
  const header = new DataView(await file.arrayBuffer())
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a
    || header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452) return false
  const width = header.getUint32(16)
  const height = header.getUint32(20)
  if (!width || !height || Math.max(width, height) > GALLERY_IMAGE_SIDE
    || Math.max(width, height) > Math.min(width, height) * GALLERY_IMAGE_RATIO
    || header.getUint8(24) !== 8 || ![2, 6].includes(header.getUint8(25))
    || header.getUint8(26) || header.getUint8(27) || header.getUint8(28)) return false
  let offset = 33
  while (offset + 12 <= header.byteLength) {
    const end = offset + 12 + header.getUint32(offset)
    const chunk = header.getUint32(offset + 4)
    if (end > header.byteLength || chunk === 0x65584966) return false
    if (chunk === 0x49454e44) return end === header.byteLength
    offset = end
  }
  return false
}

export async function normalizedImage(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size < 1 || file.size > GALLERY_SOURCE_BYTES)
    throw new Error('invalid_gallery_image')
  const url = URL.createObjectURL(file)
  try {
    // The server still checks CRC, structure and limits, and strips metadata.
    if (await compatiblePng(file)) return file
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height || Math.max(width, height) / Math.min(width, height) > GALLERY_IMAGE_RATIO) throw new Error('invalid_gallery_image')
    const scale = Math.min(1, GALLERY_IMAGE_SIDE / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('invalid_gallery_image')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob || blob.size > GALLERY_IMAGE_BYTES) throw new Error('invalid_gallery_image')
    return blob
  } catch { throw new Error('invalid_gallery_image') }
  finally { URL.revokeObjectURL(url) }
}
