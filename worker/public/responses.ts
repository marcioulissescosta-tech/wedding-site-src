export const sensitiveHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

export function json(value: unknown, status = 200, headers?: Record<string, string>): Response {
  return Response.json(value, { status, headers: { ...sensitiveHeaders, ...headers } })
}

export const problem = (status: number, error: string, headers?: Record<string, string>) => json({ error }, status, headers)
