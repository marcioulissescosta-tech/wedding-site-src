import { useState } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { messageStates, type AdminMessage } from '../../shared/messages'
import { request } from './api'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { MuralPresentationAdmin } from './MuralPresentationAdmin'

const statusNames: Record<AdminMessage['status'], string> = {
  PRIVATE: 'Privada', PENDING_REVIEW: 'Aguardando moderação', APPROVED: 'Aprovada', REJECTED: 'Rejeitada', UNPUBLISHED: 'Despublicada',
}
const actions = {
  APPROVE: { button: 'Aprovar publicação', prompt: 'Aprovar publicação no mural?', text: 'O mural poderá mostrar o texto e a inicial autorizados.' },
  REJECT: { button: 'Rejeitar publicação', prompt: 'Rejeitar publicação?', text: 'A mensagem ficará disponível no painel.' },
  UNPUBLISH: { button: 'Despublicar do mural', prompt: 'Despublicar do mural?', text: 'A mensagem será retirada do mural e ficará disponível no painel.' },
}

function MessageCard({ item, pending, run, confirm }: { item: AdminMessage; pending: boolean; run: Run; confirm: Confirm }) {
  const options: (keyof typeof actions)[] = item.revokedAt !== null ? []
    : item.status === 'PENDING_REVIEW' ? ['APPROVE', 'REJECT']
      : item.status === 'APPROVED' ? ['UNPUBLISH', 'REJECT'] : []
  return <li>
    <h3>{item.title} · {item.sender}</h3>
    <p>{statusNames[item.status]} · {dateLabel(item.createdAt)}</p>
    <p>{item.revokedAt !== null ? 'Autorização retirada' : item.consent ? 'Publicação autorizada pelo remetente' : 'Envio privado'}</p>
    <blockquote className="message-body">{item.body}</blockquote>
    {!!options.length && <div className="actions">{options.map(action => {
      const option = actions[action]
      return <button disabled={pending} key={action} onClick={() => confirm(option.prompt, option.text, async () => {
        await run(async () => { await request(`/gifts/messages/${item.id}/moderation`, 'POST', { action, version: item.version }) }, 'Decisão de moderação registrada.')
      })}>{option.button}</button>
    })}</div>}
  </li>
}

export function MessagesAdmin({ events, revision, ...ops }: { events: EventOption[]; revision: number; pending: boolean; run: Run; confirm: Confirm }) {
  const [filter, select] = useState('queue')
  const [offset, move] = useState(0)
  const query = filter === 'queue' ? '&queue=1' : filter ? `&status=${filter}` : ''
  const messages = useQuery<Page<AdminMessage>>(`/gifts/messages?limit=${pageSize}&offset=${offset}${query}`, revision)
  return <><MuralPresentationAdmin events={events} revision={revision} {...ops} /><section className="panel" id="mensagens-admin" aria-labelledby="messages-admin-title">
    <h2 id="messages-admin-title">Mensagens de votos</h2>
    <div className="field">
      <label htmlFor="messages-admin-filter">Filtrar mensagens</label>
      <select id="messages-admin-filter" value={filter} onChange={event => { select(event.target.value); move(0) }}>
        <option value="queue">Fila com autorização para moderação</option>
        <option value="">Todas as mensagens</option>
        {messageStates.map(state => <option key={state} value={state}>{statusNames[state]}</option>)}
      </select>
    </div>
    <QueryFeedback {...messages} />
    {messages.data && <>
      {messages.data.items.length ? <ul className="cards">{messages.data.items.map(item => <MessageCard key={item.id} item={item} {...ops} />)}</ul>
        : <p>Nenhuma mensagem neste filtro.</p>}
      <Pagination offset={offset} hasMore={messages.data.hasMore} move={move} />
    </>}
  </section></>
}
