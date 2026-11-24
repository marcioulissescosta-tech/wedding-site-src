import { useId, useState, type ReactNode } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { contentLimits as limits, contentSections, defaultContent, eventDate, sectionNames, type ContentDraft, type ContentPreview,
  type ContentSection, type ContentSelection, type ContentState, type FaqContent, type HomeContent,
  type LodgingContent, type StoryContent, type EventContent } from '../../shared/siteContent'
import { EventInformation, FaqItems, LodgingItems, StoryBlocks } from '../../src/SiteContentViews'
import { get, request } from './api'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'

type Operations = { revision: number; pending: boolean; run: Run; confirm: Confirm }

function Field({ label, value, max, multi = false, set }: { label: string; value: string; max: number; multi?: boolean; set: (value: string) => void }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label>
    {multi ? <textarea id={id} rows={3} maxLength={max} value={value} onChange={event => set(event.target.value)} />
      : <input id={id} maxLength={max} value={value} onChange={event => set(event.target.value)} />}
  </div>
}

function Rows<T>({ items, label, maximum, blank, update, children }: {
  items: T[]; label: string; maximum: number; blank: T; update: (items: T[]) => void
  children: (item: T, change: (item: T) => void) => ReactNode
}) {
  function move(from: number, to: number) {
    const next = [...items]
    const [row] = next.splice(from, 1)
    next.splice(to, 0, row)
    update(next)
  }
  const name = label.toLowerCase()
  return <>
    {items.map((row, index) => <fieldset className="editorial-row" key={index}>
      <legend>{label} {index + 1}</legend>
      {children(row, next => update(items.map((item, position) => index === position ? next : item)))}
      <div className="actions">
        <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)}>Subir {name}</button>
        <button type="button" disabled={index + 1 >= items.length} onClick={() => move(index, index + 1)}>Descer {name}</button>
        <button type="button" onClick={() => update(items.filter((_, position) => position !== index))}>Remover {name}</button>
      </div>
    </fieldset>)}
    <button type="button" disabled={items.length === maximum} onClick={() => update([...items, blank])}>Adicionar {name}</button>
  </>
}

function Fields({ section, state, draft, update }: { section: ContentSection; state: ContentState; draft: ContentDraft; update: (value: ContentDraft) => void }) {
  switch (section) {
    case 'home': {
      const value = draft as HomeContent
      return <>
        <Field label="Chamada" value={value.headline} max={limits.short} set={headline => update({ ...value, headline })} />
        <Field label="Boas-vindas" value={value.welcome} max={limits.short} set={welcome => update({ ...value, welcome })} />
        <Field label="Introdução" value={value.introduction} max={limits.introduction} multi set={introduction => update({ ...value, introduction })} />
      </>
    }
    case 'story': return <Rows items={(draft as StoryContent).blocks} label="Bloco" maximum={limits.story}
      blank={{ title: '', body: '' }} update={blocks => update({ blocks })}>
      {(row, edit) => <>
        <Field label="Título do bloco" value={row.title} max={limits.short} set={title => edit({ ...row, title })} />
        <Field label="Texto da história" value={row.body} max={limits.body} multi set={body => edit({ ...row, body })} />
      </>}
    </Rows>
    case 'event': {
      const value = draft as EventContent
      return <>
        <p>Data operacional em D1 · {state.eventAt === null ? 'A definir' : `${eventDate(state.eventAt, state.timeZone)} (${state.timeZone})`}</p>
        <p>{state.detailsEnabled ? 'A aprovação dos detalhes exige local, endereço, data operacional e fuso válidos.'
          : 'Publicação de data, local e mapa bloqueada enquanto a DEC-010 estiver pendente. Local e endereço podem ser guardados em rascunho.'}</p>
        <Field label="Aviso do evento" value={value.notice} max={limits.introduction} multi set={notice => update({ ...value, notice })} />
        <Field label="Instruções gerais" value={value.instructions} max={limits.body} multi set={instructions => update({ ...value, instructions })} />
        <Field label="Nome do local" value={value.venue} max={limits.short} set={venue => update({ ...value, venue })} />
        <Field label="Endereço completo" value={value.address} max={limits.address} set={address => update({ ...value, address })} />
        <label className="check"><input type="checkbox" checked={value.map} onChange={event => update({ ...value, map: event.target.checked })} />
          Incluir link externo para o endereço revisado no mapa</label>
      </>
    }
    case 'lodging': return <Rows<LodgingContent['items'][number]> items={(draft as LodgingContent).items} label="Orientação" maximum={limits.lodging}
      blank={{ kind: 'LODGING', title: '', body: '', url: '' }} update={items => update({ items })}>
      {(row, edit) => <>
        <label>Tipo de orientação <select value={row.kind} onChange={event => edit({ ...row, kind: event.target.value as typeof row.kind })}>
          <option value="LODGING">Hospedagem</option><option value="TRANSPORT">Transporte</option>
        </select></label>
        <Field label="Título da orientação" value={row.title} max={limits.short} set={title => edit({ ...row, title })} />
        <Field label="Texto da orientação" value={row.body} max={limits.body} multi set={body => edit({ ...row, body })} />
        <Field label="Site externo HTTPS (página inicial)" value={row.url} max={limits.origin} set={url => edit({ ...row, url })} />
      </>}
    </Rows>
    case 'faq': return <Rows items={(draft as FaqContent).items} label="Pergunta" maximum={limits.faq}
      blank={{ question: '', answer: '' }} update={items => update({ items })}>
      {(row, edit) => <>
        <Field label="Pergunta do FAQ" value={row.question} max={limits.address} set={question => edit({ ...row, question })} />
        <Field label="Resposta do FAQ" value={row.answer} max={limits.body} multi set={answer => edit({ ...row, answer })} />
      </>}
    </Rows>
  }
}

function Preview({ section, preview }: { section: ContentSection; preview: ContentPreview }) {
  const draft = preview.draft
  const render = {
    home: () => { const home = draft as HomeContent; return <><p>{home.headline}</p><p>{home.welcome}</p><p className="editorial-text">{home.introduction}</p></> },
    story: () => <StoryBlocks content={draft as StoryContent} />,
    event: () => <><p className="editorial-text">{preview.eventPreview?.notice}</p><EventInformation content={preview.eventPreview ?? undefined} /></>,
    lodging: () => <LodgingItems content={draft as LodgingContent} />,
    faq: () => <FaqItems content={draft as FaqContent} />,
  }
  return <section className="panel" aria-label="Prévia do rascunho"><h3>Prévia do rascunho · versão {preview.revision}</h3>{render[section]()}</section>
}

function Editor({ path, section, state, ops }: { path: string; section: ContentSection; state: ContentState; ops: Operations }) {
  const [draft, edit] = useState(state.draft ?? defaultContent[section])
  const [dirty, mark] = useState(false)
  const [preview, show] = useState<ContentPreview>()
  function publish() {
    if (dirty || !preview || preview.revision !== state.revision) return
    ops.confirm('Aprovar e publicar o rascunho?', 'Confira as informações e os destinos dos links. A versão revisada substituirá a atual quando este evento estiver selecionado para o site.', async () => {
      await ops.run(async () => { await request(path + '/publish', 'POST', { revision: preview.revision, approve: true }) }, 'Versão aprovada e publicada.')
    })
  }
  function withdraw(remove: boolean) {
    ops.confirm(remove ? 'Retirar conteúdo da seção?' : 'Despublicar a seção?',
      remove ? 'O rascunho e a publicação serão removidos da seção.' : 'A publicação sairá do site e o rascunho ficará disponível no painel.',
      async () => { await ops.run(async () => { await request(remove ? path : path + '/unpublish', remove ? 'DELETE' : 'POST', { revision: state.revision }) },
        remove ? 'Conteúdo retirado.' : 'Seção despublicada.') })
  }
  return <>
    <p>{state.publishedRevision === null ? 'Sem versão pública' : `Versão publicada ${state.publishedRevision} · ${dateLabel(state.publishedAt!)}`}</p>
    {state.draft && <p>Rascunho disponível · revisão {state.revision}</p>}
    {dirty && <p role="status">Há alterações ainda sem salvar.</p>}
    <form onSubmit={event => {
      event.preventDefault()
      void ops.run(async () => { await request(path, 'PATCH', { revision: state.revision, draft }) }, 'Rascunho salvo.')
    }}><fieldset disabled={ops.pending}>
      <legend>Rascunho de {sectionNames[section].toLowerCase()}</legend>
      <Fields section={section} state={state} draft={draft} update={next => { edit(next); mark(true); show(undefined) }} />
      <button className="primary" disabled={!dirty}>Salvar rascunho</button>
    </fieldset></form>
    <div className="actions">
      <button disabled={!state.draft || dirty || ops.pending} onClick={() => void ops.run(async () => {
        show(await get<ContentPreview>(`${path}/preview?revision=${state.revision}`))
      }, 'Prévia carregada.')}>Pré-visualizar rascunho</button>
      <button disabled={!preview || dirty || ops.pending} onClick={publish}>Aprovar e publicar</button>
      <button disabled={state.publishedRevision === null || ops.pending} onClick={() => withdraw(false)}>Despublicar seção</button>
      <button disabled={!state.draft || ops.pending} onClick={() => withdraw(true)}>Retirar conteúdo</button>
    </div>
    {preview && <Preview section={section} preview={preview} />}
  </>
}

function ContentAudit({ event, revision }: { event: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [offset, move] = useState(0)
  const audit = useQuery<Page<{ id: number; section: ContentSection | null; action: string; actor: string; occurredAt: number; revision: number; result: string }>>(
    open ? `/content/${event}/audit?limit=${pageSize}&offset=${offset}` : undefined, revision)
  return <details onToggle={toggle => setOpen(toggle.currentTarget.open)}>
    <summary>Auditoria de conteúdo</summary>
    {open && <QueryFeedback {...audit} />}
    {audit.data && <>
      <ul className="cards">{audit.data.items.map(row => <li key={row.id}>
        <strong>{row.action} · {row.section ? sectionNames[row.section] : 'Seleção do evento'}</strong>
        <p>{row.result} · revisão {row.revision} · {dateLabel(row.occurredAt)}</p>
        <p>Ator {row.actor.slice(0, 16)}</p>
      </li>)}</ul>
      <Pagination offset={offset} hasMore={audit.data.hasMore} move={move} />
    </>}
  </details>
}

export function SiteContentAdmin({ events, ...ops }: Operations & { events: EventOption[] }) {
  const [eventChoice, choose] = useState('')
  const [section, setSection] = useState<ContentSection>('home')
  const event = eventChoice || events[0]?.id
  const path = event ? `/content/${event}/${section}` : undefined
  const state = useQuery<ContentState>(path, ops.revision)
  const selection = useQuery<ContentSelection>('/content/selection', ops.revision)
  const selected = selection.data?.eventId === event
  return <section id="conteudo-admin" className="panel" aria-labelledby="site-content-admin-title">
    <h2 id="site-content-admin-title">Conteúdo do site</h2>
    {!event ? <p>Configure um evento para editar o conteúdo do site.</p> : <>
      <div className="field"><label htmlFor="site-content-event">Evento do conteúdo</label>
        <select id="site-content-event" value={event} onChange={change => choose(change.target.value)}>
          {events.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
        </select></div>
      <QueryFeedback {...selection} />
      {selection.data && <>
        <p>{selected ? 'Este é o evento selecionado para o site público.' : 'O site apresenta as publicações do evento selecionado para exibição.'}</p>
        <button disabled={selected || ops.pending} onClick={() => ops.confirm('Selecionar este evento para o site?',
          'O site passará a exibir somente as versões aprovadas do evento selecionado.',
          async () => { await ops.run(async () => {
            await request('/content/selection', 'POST', { eventId: event, revision: selection.data?.revision, approve: true })
          }, 'Evento selecionado para o site público.') })}>Selecionar evento para o site</button>
      </>}
      <div className="field"><label htmlFor="site-content-section">Seção do site</label>
        <select id="site-content-section" value={section} onChange={change => setSection(change.target.value as ContentSection)}>
          {contentSections.map(item => <option key={item} value={item}>{sectionNames[item]}</option>)}
        </select></div>
      <QueryFeedback {...state} />
      {path && state.data && <Editor key={`${path}-${state.data.revision}`} path={path} section={section} state={state.data} ops={ops} />}
      <ContentAudit key={event} event={event} revision={ops.revision} />
    </>}
  </section>
}
