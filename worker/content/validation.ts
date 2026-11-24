import { contentLimits, eventDate, type ContentBySection, type ContentSection, type EventContent, type EventDetails } from '../../shared/siteContent'
import { exactFields } from '../public/rsvp/validation'

function object(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
}

function text(value: unknown, maximum: number, multiline = false): string | undefined {
  if (typeof value !== 'string') return
  const clean = value.replace(/\r\n?/g, '\n').trim().normalize('NFC')
  if (Array.from(clean).length > maximum || /[<>\p{Cf}]|(?:https?:\/\/|\bwww\.|\/convite(?:[/?#]|$)|\b[A-Za-z0-9_-]{43}\b)/iu.test(clean)
    || /\p{Cc}/u.test(multiline ? clean.replaceAll('\n', '') : clean)) return
  return clean
}

export function externalOrigin(value: unknown): string | undefined {
  if (value === '') return ''
  if (typeof value !== 'string' || value.length > contentLimits.origin
    || !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\/?$/i.test(value)) return
  const url = new URL(value)
  const names = url.hostname.split('.')
  if (names.some(name => name.startsWith('xn--')) || ['localhost','local','internal','test','invalid','example','onion'].includes(names.at(-1)!)) return
  return url.origin + '/'
}

function list<T>(value: unknown, maximum: number, validate: (entry: Record<string, unknown>) => T | undefined) {
  if (!Array.isArray(value) || value.length > maximum) return
  const result: T[] = []
  for (const entry of value) {
    const fields = object(entry)
    const valid = fields && validate(fields)
    if (valid === undefined) return
    result.push(valid)
  }
  return result
}

const validators: { [K in ContentSection]: (fields: Record<string, unknown>) => ContentBySection[K] | undefined } = {
  home(fields) {
    const headline = text(fields.headline, contentLimits.short)
    const welcome = text(fields.welcome, contentLimits.short)
    const introduction = text(fields.introduction, contentLimits.introduction, true)
    if (exactFields(fields, ['headline','welcome','introduction']) && headline !== undefined && welcome !== undefined && introduction !== undefined)
      return { headline, welcome, introduction }
  },
  story(fields) {
    const blocks = list(fields.blocks, contentLimits.story, row => {
      const title = text(row.title, contentLimits.short)
      const body = text(row.body, contentLimits.body, true)
      if (exactFields(row, ['title','body']) && title && body) return { title, body }
    })
    if (exactFields(fields, ['blocks']) && blocks) return { blocks }
  },
  event(fields) {
    const notice = text(fields.notice, contentLimits.introduction, true)
    const instructions = text(fields.instructions, contentLimits.body, true)
    const venue = text(fields.venue, contentLimits.short)
    const address = text(fields.address, contentLimits.address)
    if (exactFields(fields, ['notice','instructions','venue','address','map']) && notice !== undefined && instructions !== undefined
      && venue !== undefined && address !== undefined && typeof fields.map === 'boolean')
      return { notice, instructions, venue, address, map: fields.map }
  },
  lodging(fields) {
    const items = list(fields.items, contentLimits.lodging, row => {
      const title = text(row.title, contentLimits.short)
      const body = text(row.body, contentLimits.body, true)
      const url = externalOrigin(row.url)
      if (exactFields(row, ['kind','title','body','url']) && (row.kind === 'LODGING' || row.kind === 'TRANSPORT')
        && title && body && url !== undefined) return { kind: row.kind as 'LODGING' | 'TRANSPORT', title, body, url }
    })
    if (exactFields(fields, ['items']) && items) return { items }
  },
  faq(fields) {
    const items = list(fields.items, contentLimits.faq, row => {
      const question = text(row.question, contentLimits.address)
      const answer = text(row.answer, contentLimits.body, true)
      if (exactFields(row, ['question','answer']) && question && answer) return { question, answer }
    })
    if (!exactFields(fields, ['items']) || !items) return
    const keys = items.map(({ question }) => question.normalize('NFKD').replace(/[\p{M}\p{P}]/gu, '').toLowerCase().replace(/\s+/g, ' ').trim())
    if (keys.every(Boolean) && new Set(keys).size === keys.length) return { items }
  },
}

export function validatedContent<K extends ContentSection>(section: K, value: unknown): ContentBySection[K] | undefined {
  const fields = object(value)
  return fields && validators[section](fields)
}

export function readStored<K extends ContentSection>(section: K, value: string | null): ContentBySection[K] | undefined {
  if (value !== null) try { return validatedContent(section, JSON.parse(value)) } catch { return undefined }
}

export function eventDetails(content: EventContent, eventAt: number | null, timeZone: string): EventDetails | undefined {
  if (!content.venue || !content.address || eventAt === null || !Number.isSafeInteger(eventAt)
    || !/^(?:[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)+|UTC)$/.test(timeZone)) return
  try { eventDate(eventAt, timeZone) } catch { return }
  const map = new URL('https://www.google.com/maps/search/')
  map.search = new URLSearchParams({ api: '1', query: content.address }).toString()
  return { eventAt, timeZone, venue: content.venue, address: content.address, mapUrl: content.map ? map.href : null }
}
