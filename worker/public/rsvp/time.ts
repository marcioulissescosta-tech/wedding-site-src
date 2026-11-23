// Store UTC milliseconds and reject ambiguous local times at the configuration boundary.
export function toUtcMilliseconds(instant: string): number {
  const parts = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?)(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(instant)
  if (!parts) throw new Error('Use data ISO com offset ou UTC explícito.')
  const local = new Date(`${parts[1]}Z`)
  const expected = parts[1].includes('.') ? parts[1] : `${parts[1]}.000`
  if (!Number.isFinite(local.valueOf()) || local.toISOString() !== `${expected}Z`) throw new Error('Instante inválido.')
  return Date.parse(instant)
}
