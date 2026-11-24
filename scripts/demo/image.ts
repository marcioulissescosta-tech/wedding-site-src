import { crc32, deflateSync } from 'node:zlib'

export const imageWidth = 480
export const imageHeight = 320

function chunk(type: string, data: Buffer) {
  const contents = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(contents.length + 8)
  out.writeUInt32BE(data.length)
  contents.copy(out, 4)
  out.writeUInt32BE(crc32(contents), contents.length + 4)
  return out
}

export function abstractImage(tone: number) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(imageWidth, 0)
  header.writeUInt32BE(imageHeight, 4)
  header[8] = 8
  header[9] = 2
  const stride = imageWidth * 3 + 1
  const data = Buffer.alloc(stride * imageHeight)
  const palette = [[188, 130, 102], [96, 149, 135], [156, 129, 179], [197, 154, 87], [105, 125, 170]]
  const color = palette[tone % palette.length]
  for (let y = 0; y < imageHeight; y++) {
    for (let x = 0; x < imageWidth; x++) {
      const circle = Math.hypot(x - (110 + tone * 37), y - 140) < 74
      const frame = Math.min(x, y, imageWidth - x, imageHeight - y) < 24
      const blend = circle ? .85 : frame ? .32 : .13 + .28 * ((x + y) % 160) / 160
      for (let i = 0; i < 3; i++) data[y * stride + x * 3 + 1 + i] = Math.round(245 * (1 - blend) + color[i] * blend)
    }
  }
  return Uint8Array.from(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(data)), chunk('IEND', Buffer.alloc(0))])).buffer
}
