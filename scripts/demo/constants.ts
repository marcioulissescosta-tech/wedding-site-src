export const MAIN_EVENT = 'fixture-demo-main'
export const READ_ONLY_EVENT = 'fixture-demo-readonly'
export const OTHER_EVENT = 'fixture-demo-other'
export const CLOSED_EVENT = 'fixture-demo-closed'
export const PROBE_KEY = 'fixture-demo/probe'
export const DEMO_WARNING = 'SIMULAÇÃO — NÃO REALIZAR PAGAMENTO'
export const demoGroups = [
  { code: 'grupo-a', name: 'Grupo fictício Aurora', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'grupo-b', name: 'Grupo fictício Ipê', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'somente-leitura', name: 'Grupo fictício após o prazo', event: READ_ONLY_EVENT, state: 'ACTIVE' },
  { code: 'revogado', name: 'Grupo fictício revogado', event: MAIN_EVENT, state: 'REVOKED' },
  { code: 'expirado', name: 'Grupo fictício expirado', event: MAIN_EVENT, state: 'ACTIVE' },
  { code: 'outro-evento', name: 'Grupo fictício de outro evento', event: OTHER_EVENT, state: 'ACTIVE' },
  { code: 'evento-encerrado', name: 'Grupo fictício de evento encerrado', event: CLOSED_EVENT, state: 'ACTIVE' },
] as const
