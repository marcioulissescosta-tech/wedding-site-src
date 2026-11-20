export const publicRoutes = {
  '/': 'Início',
  '/nossa-historia': 'Nossa história',
  '/evento': 'O evento',
  '/hospedagem': 'Hospedagem',
  '/galeria': 'Galeria',
  '/presentes': 'Presentes',
  '/privacidade': 'Privacidade',
  '/convite': 'Meu convite',
} as const

export type PublicPath = keyof typeof publicRoutes

export function publicPath(pathname: string): PublicPath | undefined {
  const path = pathname === '/' ? '/' : pathname.replace(/\/$/, '')
  if (Object.hasOwn(publicRoutes, path)) return path as PublicPath
}
