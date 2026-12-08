import { useRef, useState } from 'react'
import type { EventOption } from '../../shared/admin'
import { games, visibleGames, type GameId, type GamesConfiguration } from '../../shared/games'
import type { ContentSelection } from '../../shared/siteContent'
import { GamesCards } from '../../src/GamesCards'
import melvin from '../../public/visual/games-melvin.webp?url'
import quiz from '../../public/visual/games-quiz.webp?url'
import bouquet from '../../public/visual/games-bouquet.webp?url'
import tie from '../../public/visual/games-tie.webp?url'
import { request } from './api'
import { Dialog, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import './games-admin.css'

const artwork: Record<GameId, string> = { melvin, quiz, bouquet, tie }
type Operations = { revision: number; pending: boolean; run: Run; confirm: Confirm; dirty: boolean; mark: (value: boolean) => void }

function GamesEditor({ path, state, ops }: { path: string; state: GamesConfiguration; ops: Operations }) {
  const [base, setBase] = useState(state)
  const [items, edit] = useState(state.items)
  const [preview, showPreview] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const newerVersion = base.version !== state.version
  if (newerVersion && !ops.dirty) {
    setBase(state)
    edit(state.items)
  }
  function change(next: typeof items) {
    edit(next)
    ops.mark(next.some((item, index) => item.id !== base.items[index].id || item.visible !== base.items[index].visible))
  }
  function move(index: number, direction: -1 | 1) {
    const next = [...items]
    const target = index + direction
    ;[next[index], next[target]] = [next[target], next[index]]
    change(next)
  }
  function publish() {
    ops.confirm('Publicar alterações dos Games?', 'A ordem e a visibilidade desta lista serão atualizadas para os convidados deste evento.', async () => {
      await ops.run(async () => {
        await request(path, 'POST', { version: base.version, items, approve: true })
        ops.mark(false)
      }, 'Alterações dos Games publicadas.')
    })
  }
  return <>
    <section className="games-admin-panel" aria-labelledby="games-catalog">
      <header className="games-admin-toolbar">
        <div><h2 id="games-catalog">Lista de jogos</h2><p>Escolha quais jogos aparecem no site e ajuste a ordem.</p></div>
        <div className="games-admin-actions">
          <button ref={trigger} type="button" disabled={ops.pending} onClick={() => showPreview(true)}>Pré-visualizar</button>
          <button type="button" className="primary" disabled={!ops.dirty || ops.pending || newerVersion} onClick={publish}>Publicar alterações</button>
        </div>
      </header>
      {newerVersion && ops.dirty && <div className="games-admin-context">
        <p>Uma versão mais recente foi publicada enquanto você editava.</p>
        <button type="button" onClick={() => ops.confirm('Carregar a versão publicada?', 'As alterações locais serão descartadas.', async () => {
          setBase(state)
          edit(state.items)
          ops.mark(false)
        })}>Carregar versão publicada</button>
      </div>}
      <fieldset disabled={ops.pending} aria-label="Visibilidade e ordem dos jogos">
        <ol className="games-admin-list">
          {items.map(({ id, visible }, index) => <li key={id}>
            <img src={artwork[id]} alt="" width={96} height={64} />
            <div className="games-admin-game">
              <h3>{games[id].title}</h3>
              <span className="games-admin-badge">Em breve</span>
            </div>
            <div className="games-admin-row-actions">
              <label>Exibir no site <input type="checkbox" checked={visible}
                aria-label={`Exibir no site · ${games[id].title}`}
                onChange={event => change(items.map(item => item.id === id ? { ...item, visible: event.target.checked } : item))} /></label>
              <div className="games-admin-actions">
                <button type="button" disabled={index === 0} aria-label={`Subir ${games[id].title}`} onClick={() => move(index, -1)}>↑</button>
                <button type="button" disabled={index === items.length - 1} aria-label={`Descer ${games[id].title}`} onClick={() => move(index, 1)}>↓</button>
              </div>
            </div>
          </li>)}
        </ol>
      </fieldset>
    </section>
    {preview && <Dialog className="games-admin-preview" title="Prévia dos Games" close={() => showPreview(false)} returnFocus={trigger.current}>
      <p>Prévia da ordem e visibilidade atuais.</p>
      <GamesCards items={visibleGames(items)} artwork={artwork} />
      <div className="games-admin-actions"><button type="button" onClick={() => showPreview(false)}>Fechar prévia</button></div>
    </Dialog>}
  </>
}

export function GamesAdmin({ events, ...ops }: Operations & { events: { data?: EventOption[]; error?: string } }) {
  const selection = useQuery<ContentSelection>('/content/selection', ops.revision)
  const [choice, choose] = useState('')
  const event = (selection.data || selection.error) ? choice || events.data?.find(item => item.id === selection.data?.eventId)?.id || events.data?.[0]?.id : undefined
  const path = event && `/games/${event}`
  const config = useQuery<GamesConfiguration>(path, ops.revision)
  return <section className="games-admin" aria-label="Administração de Games">
    <QueryFeedback {...events} />
    <QueryFeedback {...selection} />
    {events.data?.length === 0 && <p>Configure um evento para editar os jogos.</p>}
    {event && <div className="games-admin-context">
      <label className="field">Evento dos jogos
        <select value={event} disabled={ops.pending} onChange={change => {
          const next = change.target.value
          const switchEvent = () => { ops.mark(false); choose(next) }
          if (ops.dirty) ops.confirm('Descartar alterações dos Games?', 'As alterações ainda não publicadas serão perdidas ao trocar de evento.', async () => switchEvent())
          else switchEvent()
        }}>
          {events.data?.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
        </select>
      </label>
      {selection.data && selection.data.eventId !== event && <p>Este evento não está selecionado para o site público.</p>}
    </div>}
    {path && <QueryFeedback {...config} />}
    {path && config.data && <GamesEditor key={path} path={path}
      state={config.data} ops={{ ...ops, pending: ops.pending || Boolean(config.refreshing) }} />}
  </section>
}
