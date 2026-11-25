import { sensitiveHeaders } from '../public/responses.ts'

export type Value = string | number | null
export interface GiftStatement {
  bind(...values: Value[]): GiftStatement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}

export interface GiftDatabase {
  prepare(sql: string): GiftStatement
  batch<T>(statements: GiftStatement[]): Promise<{ results: T[] }[]>
}

export interface GiftBucket {
  get(key: string): Promise<{ body: ReadableStream<Uint8Array> } | null>
  put(key: string, data: ArrayBuffer, options?: { httpMetadata: { contentType: string } }): Promise<unknown>
  delete(key: string): Promise<unknown>
}

export const activeEvent = `(e.shutdown_at IS NULL OR e.shutdown_at > ?1)
  AND (e.purge_deadline_at IS NULL OR e.purge_deadline_at > ?1)`
export const retainedEvent = '(e.purge_deadline_at IS NULL OR e.purge_deadline_at > ?1)'
export const publicGift = `g.published = 1 AND g.deleted_at IS NULL AND ${activeEvent}`
export const giftFields = `g.id, g.title, g.description, g.suggested_cents AS suggestedCents,
  m.id AS mediaId, m.alt`
export const giftIdentity = `FROM gifts g JOIN events e ON e.id = g.event_id
  LEFT JOIN gift_media m ON m.id = g.media_id AND m.state = 'ACTIVE'`
export const loopback = (url: URL) => url.protocol === 'http:' && url.hostname === '127.0.0.1'
export const imageHeaders = { ...sensitiveHeaders, 'Content-Type': 'image/png' }
