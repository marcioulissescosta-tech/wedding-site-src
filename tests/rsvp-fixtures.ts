import { createFixtureRuntime, type seedGroup } from '../scripts/rsvp-fixtures'
import { expect, type Page } from '@playwright/test'
import { INVITATION_API, RSVP_CONTEXT_HEADER } from '../shared/rsvp'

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

export async function openFixture(page: Page, name = 'active') {
  const group = fixture(name)
  await page.goto(`/convite#${group.token}`)
  await expect(page.getByRole('heading', { name: group.groupName })).toBeVisible()
}

export async function sessionHeaders(token: string, origin = 'http://127.0.0.1:4173', dispatch: (request: Request) => Promise<Response> = fetch) {
  const url = new URL(`${INVITATION_API}/session`, origin)
  const response = await dispatch(new Request(url, { method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${token}` } }))
  expect(response.status).toBe(200)
  const { context } = await response.json() as { context: string }
  return { Cookie: response.headers.get('set-cookie')!.split(';')[0], [RSVP_CONTEXT_HEADER]: context }
}
