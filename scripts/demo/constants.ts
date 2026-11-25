export const MAIN_EVENT = 'fixture-demo-main'
export const READ_ONLY_EVENT = 'fixture-demo-readonly'
export const OTHER_EVENT = 'fixture-demo-other'
export const CLOSED_EVENT = 'fixture-demo-closed'
export const PROBE_KEY = 'fixture-demo/probe'
export const DEMO_WARNING = 'SIMULAÇÃO — NÃO REALIZAR PAGAMENTO'
export const adminDemoEvents = [
  { id: 'fixture-demo-admin-utc', timeZone: 'UTC' },
  { id: 'fixture-demo-admin-new-york', timeZone: 'America/New_York' },
  { id: 'fixture-demo-admin-lisbon', timeZone: 'Europe/Lisbon' },
] as const
export const adminDemoGroups = [
  { code: 'admin-utc', name: 'Grupo fictício para expiração UTC', event: adminDemoEvents[0].id, state: 'ACTIVE' },
  { code: 'admin-new-york', name: 'Grupo fictício para expiração Nova York', event: adminDemoEvents[1].id, state: 'ACTIVE' },
  { code: 'admin-lisboa', name: 'Grupo fictício para expiração Lisboa', event: adminDemoEvents[2].id, state: 'ACTIVE' },
] as const
export const rsvpDemoGroups = [
  { code: 'rsvp-duas', name: 'Grupo fictício com duas vagas livres', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'rsvp-zero', name: 'Grupo fictício sem vagas adicionais', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'rsvp-limite', name: 'Grupo fictício com capacidade total atingida', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'rsvp-legados', name: 'Grupo fictício com acompanhantes legados', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'rsvp-compactacao', name: 'Grupo fictício com dois acompanhantes confirmados', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'rsvp-rotacionado', name: 'Credenciais anteriores de convite fictício rotacionado', event: MAIN_EVENT, state: 'ACTIVE' },
] as const
export const demoGroups = [
  { code: 'grupo-a', name: 'Grupo fictício Aurora', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'grupo-b', name: 'Grupo fictício Ipê', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'somente-leitura', name: 'Grupo fictício após o prazo', event: READ_ONLY_EVENT, state: 'ACTIVE' },
  { code: 'revogado', name: 'Grupo fictício revogado', event: MAIN_EVENT, state: 'REVOKED' },
  { code: 'expirado', name: 'Grupo fictício expirado', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'outro-evento', name: 'Grupo fictício de outro evento', event: OTHER_EVENT, state: 'ACTIVE' },
  { code: 'evento-encerrado', name: 'Grupo fictício de evento encerrado', event: CLOSED_EVENT, state: 'ACTIVE' },
  ...rsvpDemoGroups,
  ...adminDemoGroups,
] as const
