import type { seedGroup } from '../../scripts/rsvp-fixtures'
import type { AccessBindings } from '../../worker/admin/access'
import type { InviteCodeBindings } from '../../worker/public/rsvp/code'
import { ACCESS_ASSERTION_HEADER, ADMIN_API } from '../../shared/admin'

export function runtime() {
  return JSON.parse(process.env.ADMIN_TEST_RUNTIME ?? '{}') as {
    origin: string; bindings: AccessBindings & Pick<InviteCodeBindings, 'INVITE_CODE_PEPPER'>; credentials: Record<string, string>
  }
}

export function fixture(name: string) {
  const data = JSON.parse(process.env.ADMIN_TEST_FIXTURES ?? '{}') as Record<string, Awaited<ReturnType<typeof seedGroup>>>
  if (!data[name]) throw new Error('Synthetic admin fixture unavailable.')
  return data[name]
}

export function call(path: string, options: { method?: string; body?: object; jwt?: string | null; origin?: string } = {}) {
  const { origin, credentials } = runtime()
  const headers = new Headers({ Origin: options.origin ?? origin })
  if (options.jwt !== null) headers.set(ACCESS_ASSERTION_HEADER, options.jwt ?? credentials.valid)
  if (options.body) headers.set('Content-Type', 'application/json')
  return fetch(`${origin}${ADMIN_API}${path}`, { method: options.method ?? 'GET', headers,
    body: options.body ? JSON.stringify(options.body) : undefined, redirect: 'manual' })
}
