import { INVITED_GALLERY_API } from './gallery.ts'

export const GUEST_UPLOADS = INVITED_GALLERY_API + '/uploads'
export const GUEST_WITHDRAW = '/api/gallery/withdraw'
export const PHOTO_CONSENT_VERSION = 'gallery-v1'
export const GUEST_PHOTO_SOURCE_BYTES = 15_000_000
export const GUEST_PHOTO_BATCH = 10
export const GUEST_PHOTO_QUOTA = 50
export const guestPhotoStatuses = ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'UNPUBLISHED', 'WITHDRAWN', 'DELETED'] as const
export type GuestPhotoStatus = typeof guestPhotoStatuses[number]
export interface GuestPhotoReview {
  id: string; eventId: string; version: number; status: GuestPhotoStatus; published: boolean; albumPublished: boolean
  visibility: 'PRIVATE' | 'INVITED'
  mediaId: string | null; title: string; alt: string; caption: string; createdAt: number
}
export interface GuestPhotoResult { id: string; receipt: string | null }
export interface GalleryAdminSummary {
  albums: number
  publishedAlbums: number
  publicSubmissions: number
  submissions: Record<GuestPhotoStatus, number> & { all: number }
}
