export const ADMIN_GAMES_API = '/api/admin/games'
export const GAMES_API = '/api/games'

export const games = {
  melvin: { title: 'Pegue o Melvin', description: 'Ele roubou o buquê!', alt: 'Gato Ragdoll carregando um buquê na boca' },
  quiz: { title: 'Quiz dos noivos', description: 'Perguntas sobre Luzia, Márcio e o casamento.', alt: '' },
  bouquet: { title: 'Quem vai ficar com o buquê?', description: 'Dê seu palpite sobre quem vai pegar o buquê.', alt: '' },
  tie: { title: 'Gravata online', description: 'A brincadeira tradicional da gravata em versão digital.', alt: '' },
} as const

export type GameId = keyof typeof games
export type GameSetting = { id: GameId; visible: boolean }
export type GamesConfiguration = { version: number; items: GameSetting[] }

export const defaultGames = (): GameSetting[] => (Object.keys(games) as GameId[]).map(id => ({ id, visible: true }))
export const visibleGames = (items: GameSetting[]) => items.filter(item => item.visible).map(item => item.id)
