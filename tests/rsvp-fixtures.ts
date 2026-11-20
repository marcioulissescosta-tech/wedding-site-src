import { createFixtureRuntime, type seedGroup } from '../scripts/rsvp-fixtures'

export function fixture(name: string) {
  const fixtures = JSON.parse(process.env.RSVP_TEST_FIXTURES ?? '{}') as Record<string, Awaited<ReturnType<typeof seedGroup>>>
  if (!fixtures[name]) throw new Error('Missing synthetic invite fixture.')
  return fixtures[name]
}

export function databaseRuntime() {
  const state = process.env.RSVP_TEST_STATE
  if (!state) throw new Error('Missing isolated D1 test state.')
  return createFixtureRuntime(state)
}
