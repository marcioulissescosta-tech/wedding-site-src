export const CONTENT_API = '/api/content/site'
export const INVITED_CONTENT_API = '/api/content/invited'
export const ADMIN_CONTENT_API = '/api/admin/content'
export const contentSections = ['home', 'story', 'event', 'lodging', 'faq'] as const
export type ContentSection = typeof contentSections[number]
export const sectionNames: Record<ContentSection, string> = {
  home: 'Página inicial', story: 'Nossa história', event: 'Evento', lodging: 'Hospedagem e transporte', faq: 'Perguntas frequentes',
}
export const contentLimits = { short: 120, introduction: 400, body: 1800, address: 240, origin: 253, story: 8, lodging: 10, faq: 12 } as const

export interface HomeContent { headline: string; welcome: string; introduction: string }
export interface StoryContent { blocks: { title: string; body: string }[] }
export interface EventContent { notice: string; instructions: string; venue: string; address: string; map: boolean }
export interface LodgingContent { items: { kind: 'LODGING' | 'TRANSPORT'; title: string; body: string; url: string }[] }
export interface FaqContent { items: { question: string; answer: string }[] }
export interface ContentBySection { home: HomeContent; story: StoryContent; event: EventContent; lodging: LodgingContent; faq: FaqContent }
export interface EventDetails { eventAt: number; timeZone: string; venue: string; address: string; mapUrl: string | null }
export interface EventPublic { notice: string; instructions: string; details: EventDetails | null }
export type SiteContent = Partial<Omit<ContentBySection, 'event'> & { event: EventPublic }>
export type ContentDraft = ContentBySection[ContentSection]
export interface ContentState {
  revision: number
  draft: ContentDraft | null
  publishedRevision: number | null
  publishedAt: number | null
  eventAt: number | null
  timeZone: string
  detailsEnabled: boolean
}
export interface ContentSelection { eventId: string | null; revision: number }
export interface ContentPreview { revision: number; draft: ContentDraft; eventPreview: EventPublic | null }
export const isContentSection = (value: string): value is ContentSection => contentSections.includes(value as ContentSection)

export const defaultContent: ContentBySection = {
  home: { headline: '', welcome: '', introduction: '' },
  story: { blocks: [] },
  event: { notice: '', instructions: '', venue: '', address: '', map: false },
  lodging: { items: [] },
  faq: { items: [] },
}

export function eventDate(eventAt: number, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'full', timeStyle: 'short', timeZone,
  }).format(eventAt)
}
