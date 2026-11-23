import type { seedGift } from '../scripts/gifts-fixtures'

export function giftFixture(key: string) {
  const fixtures = JSON.parse(process.env.GIFT_TEST_FIXTURES ?? '{}') as Record<string, Awaited<ReturnType<typeof seedGift>>>
  if (!fixtures[key]) throw new Error('Missing synthetic gift fixture.')
  return fixtures[key]
}
