import type { GiftBucket } from './storage'

type Image = { data: ArrayBuffer; width: number; height: number }
interface CleanupRepository<Asset extends { key: string }> {
  cleanupCandidates(): Promise<string[]>
  claimCleanup(id: string): Promise<Asset | null>
  finishCleanup(asset: Asset): Promise<boolean>
}
interface UploadRepository<Target, Asset extends { key: string }> extends CleanupRepository<Asset> {
  stage(target: Target, image: Image, alt: string): Promise<Asset | null>
  attach(target: Target, version: number, asset: Asset): Promise<boolean>
  imageFailure(target: Target): Promise<void>
  abandon(asset: Asset): Promise<void>
}

export async function cleanupGiftMedia<Asset extends { key: string }>(repo: CleanupRepository<Asset>, bucket: GiftBucket) {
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

export async function attachGiftImage<Target, Asset extends { key: string }>(
  repo: UploadRepository<Target, Asset>, bucket: GiftBucket, target: Target, version: number, image: Image, alt: string,
) {
  const asset = await repo.stage(target, image, alt)
  if (!asset) return false
  try {
    await bucket.put(asset.key, image.data, { httpMetadata: { contentType: 'image/png' } })
  } catch (error) {
    await repo.imageFailure(target).catch(() => undefined)
    await repo.abandon(asset).catch(() => undefined)
    await cleanupGiftMedia(repo, bucket).catch(() => undefined)
    throw error
  }
  try {
    return await repo.attach(target, version, asset)
  } finally {
    // A lost D1 acknowledgement must not discard an image the transaction attached.
    await repo.abandon(asset).catch(() => undefined)
    await cleanupGiftMedia(repo, bucket).catch(() => undefined)
  }
}
