export const GIFT_AI_API = '/api/ai/gift-message'
export const MURAL_API = '/api/gifts/mural'
export const REVOKE_API = '/api/gifts/messages/revoke'
export const REVOKE_PROTECTION_API = '/api/gifts/messages/revoke-protection'
export const ADMIN_MESSAGES_API = '/api/admin/gifts/messages'
export const MESSAGE_LIMIT = 500
export const messageTones = {
  romantico: 'Romântico',
  divertido: 'Divertido',
  emocionante: 'Emocionante',
  elegante: 'Elegante',
} as const
export type MessageTone = keyof typeof messageTones
export const messageStates = ['PRIVATE', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'UNPUBLISHED'] as const
export type MessageState = typeof messageStates[number]
export interface MessageInput { body: string; consent: boolean; mode: 'MANUAL' | 'AI_ASSISTED' }
export const muralLabels = { CARDS: 'Cards', COMIC_BUBBLES: 'Balões', QUOTES: 'Quotes' } as const
export type MuralLayout = keyof typeof muralLabels
export const isMuralLayout = (value: unknown): value is MuralLayout => typeof value === 'string' && Object.hasOwn(muralLabels, value)
export interface MuralReaction { likes: number; likedByInvitation: boolean }
export interface MuralEntry extends MuralReaction { id: string; body: string; author: string }
export interface MuralPage { items: MuralEntry[]; nextCursor: string | null; layout: MuralLayout }
export interface MuralPresentation { draftLayout: MuralLayout; publishedLayout: MuralLayout; version: number; publishedAt: number | null }
export interface AdminMessage extends MessageInput {
  id: string
  title: string
  sender: string
  status: MessageState
  revokedAt: number | null
  createdAt: number
  version: number
}
export interface AdminMessagePage {
  items: AdminMessage[]
  hasMore: boolean
  counts: Record<MessageState | 'all' | 'queue', number>
}
export interface AdminMuralPage extends AdminMessagePage {
  items: (AdminMessage & { canApprove: boolean })[]
  total: number
}
export const isMessageReceipt = (value: unknown): value is string => typeof value === 'string' && /^[\da-f]{64}$/.test(value)
