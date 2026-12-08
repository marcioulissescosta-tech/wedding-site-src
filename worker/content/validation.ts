import { contentLimits, eventDate, type ContentBySection, type ContentSection, type EventContent, type EventDetails } from '../../shared/siteContent'
import { exactFields } from '../public/rsvp/validation'
import { isOpaqueId } from '../../shared/rsvp'
import { civilTimeInstant } from '../../shared/eventTime'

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

function catalog<T>(fields: Record<string, unknown>, parse: (entry: Record<string, unknown>,
  getId: (value: unknown) => string | undefined) => T | undefined) {
  if (!exactFields(fields, ['sections'])) return
  const ids = new Set<string>()
  const getId = (value: unknown) => {
    if (typeof value !== 'string' || !isOpaqueId(value) || ids.has(value)) return
    ids.add(value)
    return value
  }
  const sections = list(fields.sections, contentLimits.extraSections, row => parse(row, getId))
  if (sections) return { sections }
}

function catalogText(value: unknown, maximum: number, multiline = false) {
  const clean = text(value, maximum, multiline)
  if (clean !== undefined && !/(?:[a-z][a-z0-9+.-]*:\/\/|\b(?:spotify|mailto|javascript|data):|\/\/[a-z0-9-]+\.)/iu.test(clean)) return clean
}

const validators: { [K in ContentSection]: (fields: Record<string, unknown>) => ContentBySection[K] | undefined } = {
  home(fields) {
    const headline = text(fields.headline, contentLimits.short)
    const welcome = text(fields.welcome, contentLimits.short)
    const introduction = text(fields.introduction, contentLimits.introduction, true)
    const withHero = Object.hasOwn(fields, 'hero')
    if (!exactFields(fields, withHero ? ['headline','welcome','introduction','hero'] : ['headline','welcome','introduction'])
      || headline === undefined || welcome === undefined || introduction === undefined) return
    if (!withHero) return { headline, welcome, introduction }
    const hero = object(fields.hero)
    if (!hero || !exactFields(hero, ['id','alt','approvedForPublicUse']) || typeof hero.id !== 'string' || !isOpaqueId(hero.id)
      || typeof hero.approvedForPublicUse !== 'boolean') return
    const alt = text(hero.alt, 160)
    if (alt !== undefined) return { headline, welcome, introduction, hero: { id: hero.id, alt, approvedForPublicUse: hero.approvedForPublicUse } }
  },
  story(fields) {
    const blocks = list(fields.blocks, contentLimits.story, row => {
      const title = text(row.title, contentLimits.short)
      const body = text(row.body, contentLimits.body, true)
      const withImage = Object.hasOwn(row, 'image')
      if (!exactFields(row, withImage ? ['title', 'body', 'image'] : ['title', 'body']) || !title || !body) return
      if (!withImage) return { title, body }
      const image = object(row.image)
      if (!image || !exactFields(image, ['id', 'alt']) || typeof image.id !== 'string' || !isOpaqueId(image.id)) return
      const alt = text(image.alt, 160)
      if (alt !== undefined) return { title, body, image: { id: image.id, alt } }
    })
    if (exactFields(fields, ['blocks']) && blocks) return { blocks }
  },
  event(fields) {
    const notice = text(fields.notice, contentLimits.introduction, true)
    const instructions = text(fields.instructions, contentLimits.body, true)
    const venue = text(fields.venue, contentLimits.short)
    const address = text(fields.address, contentLimits.address)
    const hasSchedule = Object.hasOwn(fields, 'schedule')
    if (!exactFields(fields, ['notice','instructions','venue','address','map', ...(hasSchedule ? ['schedule'] : [])])
      || notice === undefined || instructions === undefined || venue === undefined || address === undefined || typeof fields.map !== 'boolean') return
    const event: EventContent = { notice, instructions, venue, address, map: fields.map }
    if (!hasSchedule) return event
    const schedule = object(fields.schedule)
    if (!schedule || !exactFields(schedule, ['date', 'time', 'timeZone']) || typeof schedule.date !== 'string'
      || typeof schedule.time !== 'string' || typeof schedule.timeZone !== 'string' || schedule.timeZone.length > 100) return
    const { date, time, timeZone } = schedule
    try { civilTimeInstant(date, time, timeZone) } catch { return }
    return { ...event, schedule: { date, time, timeZone } }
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
  playlist(fields) {
    return catalog(fields, (row, getId) => {
      if (!exactFields(row, ['id','title','tracks'])) return
      const id = getId(row.id)
      const title = catalogText(row.title, contentLimits.short)
      const tracks = list(row.tracks, contentLimits.playlistTracks, track => {
        const id = getId(track.id)
        const title = catalogText(track.title, contentLimits.short)
        const artist = catalogText(track.artist, contentLimits.short)
        if (exactFields(track, ['id','title','artist']) && id && title && artist) return { id, title, artist }
      })
      if (id && title && tracks) return { id, title, tracks }
    })
  },
  'dress-code'(fields) {
    return catalog(fields, (row, getId) => {
      if (!exactFields(row, ['id','title','note','colors'])) return
      const id = getId(row.id)
      const title = catalogText(row.title, contentLimits.short)
      const note = catalogText(row.note, contentLimits.extraNote, true)
      const colors = list(row.colors, contentLimits.dressColors, color => {
        const id = getId(color.id)
        const name = catalogText(color.name, contentLimits.short)
        const note = catalogText(color.note, contentLimits.extraNote, true)
        const withSwatches = Object.hasOwn(color, 'swatches')
        if (!exactFields(color, withSwatches ? ['id','name','note','swatches'] : ['id','name','note'])
          || !id || !name || note === undefined) return
        if (!withSwatches) return { id, name, note }
        const { swatches } = color
        if (!Array.isArray(swatches) || swatches.length > contentLimits.dressSwatches
          || !swatches.every(value => typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value))) return
        return { id, name, note, swatches: swatches.map(value => value.toLowerCase()) }
      })
      if (id && title && note !== undefined && colors) return { id, title, note, colors }
    })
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
  const completeLocation = Boolean(content.venue && content.address)
  const scheduleOnly = Boolean(content.schedule && !content.venue && !content.address && !content.map)
  if ((!completeLocation && !scheduleOnly) || eventAt === null || !Number.isSafeInteger(eventAt)
    || !/^(?:[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)+|UTC)$/.test(timeZone)) return
  try { eventDate(eventAt, timeZone) } catch { return }
  const map = new URL('https://www.google.com/maps/search/')
  map.search = new URLSearchParams({ api: '1', query: content.address }).toString()
  return { eventAt, timeZone, venue: content.venue, address: content.address, mapUrl: content.map ? map.href : null }
}
