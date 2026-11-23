import type { AdminGift } from '../../shared/gifts'
import type { GiftAdminRepository } from './admin-repository'
import type { GiftBucket } from './storage'

export async function cleanupGiftMedia(repo: GiftAdminRepository, bucket: GiftBucket) {
  let deleted = 0
  let pending = 0
  for (const id of await repo.cleanupCandidates()) {
    try {
      const asset = await repo.claimCleanup(id)
      if (!asset) continue
      await bucket.delete(asset.key)
      if (await repo.finishCleanup(asset)) deleted++
    } catch { pending++ }
  }
  return { deleted, pending }
}

export async function attachGiftImage(repo: GiftAdminRepository, bucket: GiftBucket, gift: AdminGift, version: number,
  image: { data: ArrayBuffer; width: number; height: number }, alt: string) {
  const asset = await repo.stage(gift, image, alt)
  if (!asset) return false
  try {
    await bucket.put(asset.key, image.data, { httpMetadata: { contentType: 'image/png' } })
  } catch (error) {
    await repo.imageFailure(gift).catch(() => undefined)
    await repo.abandon(asset).catch(() => undefined)
    await cleanupGiftMedia(repo, bucket).catch(() => undefined)
    throw error
  }
  try {
    return await repo.attach(gift, version, asset)
  } finally {
    // A lost D1 acknowledgement must not discard an image the transaction attached.
    await repo.abandon(asset).catch(() => undefined)
    await cleanupGiftMedia(repo, bucket).catch(() => undefined)
  }
}
