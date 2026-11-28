import { useState } from 'react'
import type { EventOption } from '../../shared/admin'
import { muralLabels, type MuralEntry, type MuralPresentation } from '../../shared/messages'
import { MuralEntries } from '../../src/MuralEntries'
import { request } from './api'
import { dateLabel, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'

interface Operations { revision: number; pending: boolean; run: Run; confirm: Confirm }
type Preview = { settings: MuralPresentation; items: Omit<MuralEntry, 'likedByInvitation'>[] }

function PresentationForm({ eventId, revision, pending, run, confirm }: { eventId: string } & Operations) {
  const path = '/gifts/messages/presentation/' + encodeURIComponent(eventId)
  const [showPreview, preview] = useState(false)
  const query = useQuery<MuralPresentation>(path, revision)
  const sample = useQuery<Preview>(showPreview ? path + '/preview' : undefined, revision)
  const settings = query.data
  const busy = pending || query.refreshing
  return <>
    <QueryFeedback {...query} />
    {settings && <>
      <p>Layout publicado {muralLabels[settings.publishedLayout]}.</p>
      <form key={settings.version} onSubmit={event => {
        event.preventDefault()
        const layout = new FormData(event.currentTarget).get('layout')
        void run(async () => { await request(path, 'PATCH', { version: settings.version, layout }) }, 'Rascunho do mural salvo.')
      }}>
        <div className="field">
          <label htmlFor="mural-layout">Layout do mural</label>
          <select id="mural-layout" name="layout" defaultValue={settings.draftLayout} disabled={busy}>
            {Object.entries(muralLabels).map(([layout, label]) => <option key={layout} value={layout}>{label}</option>)}
          </select>
        </div>
        <button disabled={busy}>Salvar rascunho</button>
      </form>
      <div className="actions">
        <button type="button" aria-expanded={showPreview} aria-controls="mural-admin-preview" onClick={() => preview(value => !value)}>
          {showPreview ? 'Fechar prévia' : 'Pré-visualizar rascunho'}
        </button>
        <button type="button" disabled={busy || settings.version === 0 || (settings.publishedAt !== null && settings.draftLayout === settings.publishedLayout)}
          onClick={() => confirm('Publicar layout do mural?', 'O layout do rascunho será aplicado a todos os recados publicados deste evento.', async () => {
            await run(async () => { await request(path + '/publish', 'POST', { version: settings.version }) }, 'Layout do mural publicado.')
          })}>Publicar layout</button>
      </div>
    </>}
    <div id="mural-admin-preview" hidden={!showPreview}>
      {showPreview && <>
        <h3>Prévia administrativa</h3>
        <QueryFeedback {...sample} />
        {sample.data?.items.length === 0 && <p>Exemplo de layout para um mural sem recados publicados.</p>}
        {sample.data && <MuralEntries layout={sample.data.settings.draftLayout} items={sample.data.items.length ? sample.data.items : [{
          id: 'preview-example', author: 'A.', body: 'Que esta nova etapa seja cheia de alegria e companheirismo.', likes: 0,
        }]} />}
      </>}
    </div>
  </>
}

export function MuralPresentationAdmin({ events, ...operations }: { events: EventOption[] } & Operations) {
  const [selected, select] = useState('')
  return <section className="panel" aria-labelledby="mural-admin-settings">
    <h2 id="mural-admin-settings">Configuração do mural</h2>
    <div className="field">
      <label htmlFor="mural-event">Evento do mural</label>
      <select id="mural-event" value={selected} onChange={event => select(event.target.value)}>
        <option value="">Selecione o evento</option>
        {events.map(event => <option key={event.id} value={event.id}>{dateLabel(event.deadline)} · {event.id}</option>)}
      </select>
    </div>
    {selected && <PresentationForm key={selected} eventId={selected} {...operations} />}
  </section>
}
