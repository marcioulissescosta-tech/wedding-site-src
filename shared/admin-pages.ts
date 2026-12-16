export const ADMIN_PAGES = [
  { path: '/resumo', label: 'Resumo' },
  { path: '/conteudo', label: 'Conteúdo do site' },
  { path: '/convidados', label: 'Convidados' },
  { path: '/presentes', label: 'Presentes' },
  { path: '/mural', label: 'Mural' },
  { path: '/galeria', label: 'Galeria' },
  { path: '/games', label: 'Games' },
] as const

export type AdminPagePath = (typeof ADMIN_PAGES)[number]['path']

export function adminPage(path: string) {
  return ADMIN_PAGES.find(page => page.path === path)
}
