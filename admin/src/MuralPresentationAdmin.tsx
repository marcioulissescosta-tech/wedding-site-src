import { useEffect, useState, type ReactNode } from 'react'
import type { EventOption } from '../../shared/admin'
import { isMuralLayout, muralLabels, type MuralEntry, type MuralLayout, type MuralPresentation } from '../../shared/messages'
import { MuralEntries } from '../../src/MuralEntries'
import { request } from './api'
import { dateLabel, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { MuralAdminDrawer } from './MuralAdminDrawer'

interface Operations { revision: number; pending: boolean; run: Run; confirm: Confirm }
type Preview = { settings: MuralPresentation; items: Omit<MuralEntry, 'likedByInvitation'>[] }
const previewExample = {
  id: 'preview-example', author: 'A.', body: 'Que esta nova etapa seja cheia de alegria e companheirismo.', likes: 0,
}

function LayoutPreview({ path, revision, trigger, close }: { path: string; revision: number; trigger: HTMLElement; close: () => void }) {
  const sample = useQuery<Preview>(path + '/preview', revision)
  return <MuralAdminDrawer title="Prévia visual · Mural público" trigger={trigger} close={close} footer="Fechar prévia">
    <div className="mural-admin-preview">
      <p>Luzia &amp; Marcio · Site dos convidados</p>
      <h3>Mensagens para os noivos</h3>
      <QueryFeedback {...sample} />
      {sample.data && <>
        <p>Prévia do estilo: {muralLabels[sample.data.settings.draftLayout]} (rascunho salvo)</p>
        {!sample.data.items.length && <p className="mural-admin-quiet">Exemplo de layout para um mural sem recados publicados.</p>}
        <MuralEntries layout={sample.data.settings.draftLayout} items={sample.data.items.length ? sample.data.items : [previewExample]} editorialCards />
      </>}
    </div>
  </MuralAdminDrawer>
}

export function MuralPresentationAdmin({ events, revision, pending, run, confirm, dirty, mark, renderHeader }: {
  events: EventOption[]; dirty: boolean; mark: (value: boolean) => void; renderHeader: (action: ReactNode) => ReactNode
} & Operations) {
  const [selected, select] = useState('')
  const [preview, setPreview] = useState<HTMLElement>()
  const [edit, setEdit] = useState<{ layout: MuralLayout; version: number }>()
  const path = selected ? '/gifts/messages/presentation/' + encodeURIComponent(selected) : undefined
  const query = useQuery<MuralPresentation>(path, revision)
  const settings = query.data
  const busy = pending || query.refreshing
  const layout = edit?.layout ?? settings?.draftLayout

  useEffect(() => {
    if (!dirty) return
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [dirty])

  function discard() {
    setEdit(undefined)
    mark(false)
  }

  const previewButton = <button type="button" className="mural-admin-button" disabled={busy || !settings}
    onClick={event => setPreview(event.currentTarget)}>Pré-visualizar</button>

  return <>
    {renderHeader(previewButton)}
    <section className="mural-admin-surface" aria-labelledby="mural-admin-settings">
      <header className="mural-admin-surface-head"><h2 id="mural-admin-settings">Apresentação do mural</h2>
        <p>Escolha uma aparência, salve e visualize antes de publicar.</p></header>
      <div className="mural-admin-layout">
        <h3>Escolha a apresentação do Mural</h3>
        <p>O rascunho salvo é independente do layout atualmente publicado.</p>
        <div className="mural-admin-field">
          <label htmlFor="mural-event">Evento do mural</label>
          <select id="mural-event" value={selected} disabled={pending} onChange={event => {
            if (dirty && !window.confirm('Descartar alterações sem salvar?')) return
            discard()
            select(event.target.value)
          }}>
            <option value="">Selecione o evento</option>
            {events.map(event => <option key={event.id} value={event.id}>{dateLabel(event.deadline)} · {event.id}</option>)}
          </select>
        </div>
        {path && <QueryFeedback {...query} />}
        {path && settings && layout && <form onSubmit={event => {
          event.preventDefault()
          void run(async () => { await request(path, 'PATCH', { version: edit?.version ?? settings.version, layout }) },
            'Rascunho do mural salvo.').then(saved => { if (saved) discard() })
        }}>
          <div className="mural-admin-field">
            <label htmlFor="mural-layout">Estilo de apresentação</label>
            <select id="mural-layout" value={layout} disabled={busy} onChange={event => {
              const value = event.target.value
              if (!isMuralLayout(value)) return
              if (value === settings.draftLayout) discard()
              else { setEdit({ layout: value, version: edit?.version ?? settings.version }); mark(true) }
            }}>
              {Object.entries(muralLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <p className="mural-admin-layout-states">
            <span className="mural-admin-pill" data-tone="gray">Rascunho: {muralLabels[settings.draftLayout]}</span>
            <span className="mural-admin-pill" data-tone="green">Publicado: {muralLabels[settings.publishedLayout]}</span>
          </p>
          {dirty && <p className="mural-admin-quiet">Há mudanças sem salvar. A prévia usa o rascunho salvo.</p>}
          <div className="mural-admin-actions">
            <button className="mural-admin-button" disabled={busy}>Salvar rascunho</button>
            {previewButton}
            <button type="button" className="mural-admin-button primary" disabled={busy || dirty || settings.version === 0 ||
              (settings.publishedAt !== null && settings.draftLayout === settings.publishedLayout)}
              onClick={() => confirm('Publicar layout do mural?', 'O layout do rascunho será aplicado aos recados publicados deste evento.', async () => {
                await run(async () => { await request(path + '/publish', 'POST', { version: settings.version }) }, 'Layout do mural publicado.')
              })}>Publicar layout</button>
            {dirty && <button type="button" className="mural-admin-button" disabled={busy} onClick={discard}>Descartar mudanças</button>}
          </div>
        </form>}
        <p className="mural-admin-preview-note mural-admin-quiet">A prévia apresenta o rascunho salvo e os recados publicados do evento.</p>
      </div>
    </section>
    {path && preview && <LayoutPreview path={path} revision={revision} trigger={preview} close={() => setPreview(undefined)} />}
  </>
}
