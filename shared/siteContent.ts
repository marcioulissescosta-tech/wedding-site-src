export const CONTENT_API = '/api/content/site'
export const INVITED_CONTENT_API = '/api/content/invited'
export const ADMIN_CONTENT_API = '/api/admin/content'
export const HOME_MEDIA_API = '/api/content/home-media'
export const STORY_MEDIA_API = '/api/content/story-media'
export const eventExtraSections = ['playlist', 'dress-code'] as const
export type EventExtraSection = typeof eventExtraSections[number]
export const eventExtraPath = (section: EventExtraSection) => `${INVITED_CONTENT_API}/${section}`
export const contentSections = ['home', 'story', 'event', 'lodging', 'faq', ...eventExtraSections] as const
export type ContentSection = typeof contentSections[number]
export const sectionNames: Record<ContentSection, string> = {
  home: 'Página inicial', story: 'Nossa história', event: 'Evento', lodging: 'Hospedagem e transporte', faq: 'Perguntas frequentes',
  playlist: 'Playlist da festa', 'dress-code': 'Dress-code',
}
export const contentLimits = { short: 120, introduction: 400, body: 1800, address: 240, lodgingUrl: 2048,
  story: 8, lodging: 10, faq: 12, extraSections: 8, playlistTracks: 50, dressColors: 8, dressSwatches: 8, extraNote: 160 } as const

export interface HomeHeroDraft { id: string; alt: string; approvedForPublicUse: boolean }
export interface HomeHero { id: string; alt: string; width: number; height: number }
export interface HomeContent { headline: string; welcome: string; introduction: string; hero?: HomeHeroDraft }
export type HomePublic = Omit<HomeContent, 'hero'> & { hero?: HomeHero }
export interface StoryImage { id: string; alt: string }
export interface StoryBlock { title: string; body: string; image?: StoryImage }
export interface StoryContent { blocks: StoryBlock[] }
export interface EventSchedule { date: string; time: string; timeZone: string }
export interface EventContent { notice: string; instructions: string; venue: string; address: string; map: boolean; schedule?: EventSchedule }
export interface LodgingContent { items: { kind: 'LODGING' | 'TRANSPORT'; title: string; body: string; url: string }[] }
export interface FaqContent { items: { question: string; answer: string }[] }
export interface PlaylistTrack { id: string; title: string; artist: string }
export interface DressColor { id: string; name: string; note: string; swatches?: string[] }
export interface PlaylistContent { sections: { id: string; title: string; tracks: PlaylistTrack[] }[] }
export interface DressCodeContent { sections: { id: string; title: string; note: string; colors: DressColor[] }[] }
export interface ContentBySection {
  home: HomeContent; story: StoryContent; event: EventContent; lodging: LodgingContent; faq: FaqContent
  playlist: PlaylistContent; 'dress-code': DressCodeContent
}
export interface EventDetails { eventAt: number; timeZone: string; venue: string; address: string; mapUrl: string | null }
export interface EventPublic { notice: string; instructions: string; details: EventDetails | null }
export type SiteContent = Partial<Omit<ContentBySection, 'home' | 'event' | EventExtraSection> & { home: HomePublic; event: EventPublic }>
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
  playlist: { sections: [] },
  'dress-code': { sections: [] },
}

export function eventDate(eventAt: number, timeZone: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'full', timeStyle: 'short', timeZone,
  }).format(eventAt)
}
