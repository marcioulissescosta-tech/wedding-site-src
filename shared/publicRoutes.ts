export const publicRoutes = {
  '/': 'Início',
  '/nossa-historia': 'Nossa história',
  '/evento': 'O evento',
  '/hospedagem': 'Hospedagem',
  '/galeria': 'Galeria',
  '/presentes': 'Presentes',
  '/mural': 'Mural',
  '/privacidade': 'Privacidade',
  '/convite': 'Meu convite',
} as const

export type PublicPath = keyof typeof publicRoutes

export function publicPath(pathname: string): PublicPath | undefined {
  const path = pathname === '/' ? '/' : pathname.replace(/\/$/, '')
  if (Object.hasOwn(publicRoutes, path)) return path as PublicPath
}

export const anonymousPages = ['/', '/convite', '/privacidade'] as const
type AnonymousPage = (typeof anonymousPages)[number]
export type RestrictedPath = Exclude<PublicPath, AnonymousPage>

export function restrictedPath(path: PublicPath): path is RestrictedPath {
  return !(anonymousPages as readonly string[]).includes(path)
}

export function invitationDestination(value: string | null): RestrictedPath | undefined {
  // Accept only canonical, explicitly registered internal destinations.
  const path = value && publicPath(value)
  if (path && path === value && restrictedPath(path)) return path
}

export function invitationEntry(path: RestrictedPath) {
  return '/convite?' + new URLSearchParams({ destino: path })
}
