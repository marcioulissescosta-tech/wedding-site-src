import type { seedGallery } from '../scripts/gallery-fixtures'

export function galleryFixture() {
  return JSON.parse(process.env.GALLERY_TEST_FIXTURES ?? '{}') as Awaited<ReturnType<typeof seedGallery>>
}
