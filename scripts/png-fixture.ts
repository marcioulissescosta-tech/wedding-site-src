import { crc32, deflateSync } from 'node:zlib'

export function testPng() {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(2, 0)
  header.writeUInt32BE(1, 4)
  header[8] = 8
  header[9] = 2
  function chunk(type: string, bytes: Buffer) {
    const payload = Buffer.concat([Buffer.from(type), bytes])
    const result = Buffer.alloc(payload.length + 8)
    result.writeUInt32BE(bytes.length, 0)
    payload.copy(result, 4)
    result.writeUInt32BE(crc32(payload), 4 + payload.length)
    return result
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('tEXt', Buffer.from('Source\0Synthetic metadata')), chunk('IDAT', deflateSync(Buffer.from([0, 10, 90, 30, 200, 160, 110]))),
    chunk('IEND', Buffer.alloc(0))])
}
