import { INVITATION_API } from './rsvp.ts'

export const GALLERY_API = '/api/gallery'
export const INVITED_GALLERY_API = `${INVITATION_API}/gallery`
export const ADMIN_GALLERY_API = '/api/admin/gallery'
export const GALLERY_IMAGE_BYTES = 4 * 1024 * 1024
export const GALLERY_IMAGE_SIDE = 1600
export const GALLERY_IMAGE_RATIO = 8
export const GALLERY_SOURCE_BYTES = 15 * 1024 * 1024
export const galleryVisibilities = ['PRIVATE', 'INVITED', 'PUBLIC'] as const
export type GalleryVisibility = typeof galleryVisibilities[number]
export const galleryLayouts = ['GRID', 'MOSAIC', 'CAROUSEL'] as const
export type GalleryLayout = typeof galleryLayouts[number]
export const GALLERY_DEFAULT_LAYOUT: GalleryLayout = 'MOSAIC'
export const visibilityLabels: Record<GalleryVisibility, string> = { PRIVATE: 'Privado', INVITED: 'Convidados', PUBLIC: 'Convidados (PUBLIC legado)' }
export const layoutLabels: Record<GalleryLayout, string> = { GRID: 'Grade', MOSAIC: 'Mosaico', CAROUSEL: 'Carrossel' }
export const effectiveVisibility = (album: GalleryVisibility, photo: GalleryVisibility) =>
  galleryVisibilities[Math.min(galleryVisibilities.indexOf(album), galleryVisibilities.indexOf(photo))]

export interface GalleryAlbum { id: string; title: string; description: string }
export interface GalleryPhoto { id: string; mediaId: string; title: string; label: string; caption: string; alt: string; width: number; height: number }
export interface GalleryPresentation { layout: GalleryLayout; displayLabels: boolean }
export interface GalleryView extends GalleryPresentation { album: GalleryAlbum; items: GalleryPhoto[]; hasMore: boolean }
export interface GalleryControls { eventId: string; visibility: GalleryVisibility; published: boolean; version: number; sortOrder: number }
export type AlbumAdmin = GalleryAlbum & GalleryControls & { system?: 'guest_uploads' | null }
export type PhotoAdmin = Omit<GalleryPhoto, 'mediaId' | 'width' | 'height'> & GalleryControls & { albumId: string; mediaId: string | null }
export type GalleryAdminPage<T> = { items: T[]; hasMore: boolean; total: number }
export type AlbumAdminRow = AlbumAdmin & { photoCount: number; publishedPhotoCount: number; visiblePhotoCount: number; coverMediaId: string | null }
export type GalleryAdminPreview = Pick<GalleryView, 'album' | 'items'>
export type GalleryPosition = { reference: string; side: 'before' | 'after' }
