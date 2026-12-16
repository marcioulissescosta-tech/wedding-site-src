import { games, type GameId } from '../shared/games'
import './games.css'

export function GamesCards({ items, artwork }: { items: GameId[]; artwork: Record<GameId, string> }) {
  if (!items.length) return <p className="games-empty">Nenhum jogo disponível no momento.</p>
  return <section className="event-grid games-grid" aria-label="Jogos">
    {items.map(id => {
      const game = games[id]
      return <article key={id} className="event-card games-card" aria-label={game.title}>
        <img src={artwork[id]} alt={game.alt} width={720} height={480} />
        <div className="games-card-copy">
          <span className="event-pending">Em breve</span>
          <h2>{game.title}</h2>
          <p>{game.description}</p>
          <button type="button" disabled aria-label={`Jogar ${game.title}`}>Jogar</button>
        </div>
      </article>
    })}
  </section>
}
