export const publicRoutes = {
  '/': 'Início',
  '/historia': 'Nossa história',
  '/evento': 'O evento',
  '/galeria': 'Galeria',
  '/enviar-fotos': 'Enviar fotos',
  '/presentes': 'Presentes',
  '/mural': 'Mural',
  '/games': 'Games',
  '/privacidade': 'Privacidade',
  '/convite': 'Meu Convite',
  '/rsvp': 'Confirmação de presença',
} as const
export const primaryLinks = ['/', '/historia', '/evento', '/galeria', '/presentes', '/mural', '/games', '/convite'] as const
export const lodgingDestination = '/evento#hospedagem'
export function legacyDestination(pathname: string) {
  const path = pathname.replace(/\/$/, '')
  if (path === '/hospedagem') return lodgingDestination
  if (path === '/nossa-historia') return '/historia' as const
}

export type PublicPath = keyof typeof publicRoutes

export function publicPath(pathname: string): PublicPath | undefined {
  const path = pathname === '/' ? '/' : pathname.replace(/\/$/, '')
  if (Object.hasOwn(publicRoutes, path)) return path as PublicPath
}

export const anonymousPages = ['/', '/convite', '/privacidade'] as const
type AnonymousPage = (typeof anonymousPages)[number]
export type RestrictedPath = Exclude<PublicPath, AnonymousPage>
export type InvitationDestination = RestrictedPath | typeof lodgingDestination

export function restrictedPath(path: PublicPath): path is RestrictedPath {
  return !(anonymousPages as readonly string[]).includes(path)
}

export function invitationDestination(value: string | null): InvitationDestination | undefined {
  if (value === lodgingDestination) return lodgingDestination
  if (value === '/hospedagem' || value === '/nossa-historia') return legacyDestination(value)
  // Accept only canonical, explicitly registered internal destinations.
  const path = value && publicPath(value)
  if (path && path === value && restrictedPath(path)) return path
}

export function invitationEntry(path: InvitationDestination) {
  return '/convite?' + new URLSearchParams({ destino: path })
}
