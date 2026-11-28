import jpeg, { init as initJpeg } from '@jsquash/jpeg/decode.js'
import jpegModule from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm?module'
import webp, { init as initWebp } from '@jsquash/webp/decode.js'
import webpModule from '@jsquash/webp/codec/dec/webp_dec.wasm?module'
import png, { init as initPng } from '@jsquash/png/decode.js'
import encode, { init as initEncode } from '@jsquash/png/encode.js'
import pngModule from '@jsquash/png/codec/pkg/squoosh_png_bg.wasm?module'
import type { GuestCodecs } from './guest-image'

// The Emscripten JS entry points accept a compiled module, although their .d.ts declarations omit that overload.
const jpegReady = (initJpeg as unknown as (module: WebAssembly.Module) => Promise<void>)(jpegModule)
const webpReady = (initWebp as unknown as (module: WebAssembly.Module) => Promise<void>)(webpModule)
const pngReady = Promise.all([initPng(pngModule), initEncode(pngModule)])

export const guestCodecs: GuestCodecs = {
  async decode(type, data) {
    if (type === 'image/jpeg') { await jpegReady; return jpeg(data, { preserveOrientation: false }) }
    if (type === 'image/webp') { await webpReady; return webp(data) }
    await pngReady
    return png(data)
  },
  async encode(image) {
    await pngReady
    return encode(image as ImageData)
  },
}
