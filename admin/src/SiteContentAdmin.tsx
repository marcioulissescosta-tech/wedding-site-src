import { useEffect, useId, useState, type ReactNode } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_CONTENT_API, contentLimits as limits, contentSections, defaultContent, eventDate, sectionNames, type ContentDraft, type ContentPreview,
  type ContentSection, type ContentSelection, type ContentState, type FaqContent, type HomeContent,
  type LodgingContent, type StoryContent, type EventContent, type PlaylistContent, type DressCodeContent } from '../../shared/siteContent'
import { EventExtraContent } from '../../src/EventExtras'
import { EventInformation, FaqItems, LodgingItems, StoryBlocks } from '../../src/SiteContentViews'
import { get, request } from './api'
import { dateLabel, Dialog, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import { EditorialCatalog, type CatalogGroup } from './EditorialCatalog'
import type { Confirm, Run } from './forms'
import { normalizedImage } from './normalize-image'
import './editorial.css'

type Operations = { revision: number; pending: boolean; run: Run; confirm: Confirm }

function Field({ label, value, max, multi = false, set }: { label: string; value: string; max: number; multi?: boolean; set: (value: string) => void }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label>
    {multi ? <textarea id={id} rows={3} maxLength={max} value={value} onChange={event => set(event.target.value)} />
      : <input id={id} maxLength={max} value={value} onChange={event => set(event.target.value)} />}
  </div>
}

function Rows<T>({ items, label, maximum, blank, update, children }: {
  items: T[]; label: string; maximum: number; blank: () => T; update: (items: T[]) => void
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
    <button type="button" disabled={items.length >= maximum} onClick={() => update([...items, blank()])}>Adicionar {name}</button>
  </>
}

function Fields({ section, state, draft, update }: {
  section: ContentSection; state: ContentState; draft: ContentDraft; update: (value: ContentDraft) => void
}) {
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
      blank={() => ({ title: '', body: '' })} update={blocks => update({ blocks })}>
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
      blank={() => ({ kind: 'LODGING', title: '', body: '', url: '' })} update={items => update({ items })}>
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
      blank={() => ({ question: '', answer: '' })} update={items => update({ items })}>
      {(row, edit) => <>
        <Field label="Pergunta do FAQ" value={row.question} max={limits.address} set={question => edit({ ...row, question })} />
        <Field label="Resposta do FAQ" value={row.answer} max={limits.body} multi set={answer => edit({ ...row, answer })} />
      </>}
    </Rows>
    default: return null
  }
}

function HomeMedia({ value, update, path, ops }: {
  value: HomeContent; update: (value: HomeContent) => void; path: string; ops: Operations
}) {
  return <fieldset disabled={ops.pending}>
        <label className="field">Foto principal da Home<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const image = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!image) return
          void ops.run(async () => {
            const body = await normalizedImage(image)
            const response = await fetch('/api/admin' + path + '/media', { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body,
              mode: 'same-origin', credentials: 'same-origin', redirect: 'error', referrerPolicy: 'origin', cache: 'no-store' })
            if (!response.ok) throw new Error((await response.json() as { error: string }).error)
            const { id } = await response.json() as { id: string }
            update({ ...value, hero: { id, alt: '', approvedForPublicUse: false } })
          }, 'Foto recebida. Salve o rascunho para incluí-la na prévia.')
        }} /></label>
        {value.hero && <>
          <Field label="Texto alternativo da foto principal" value={value.hero.alt} max={160}
            set={alt => update({ ...value, hero: { ...value.hero!, alt } })} />
          <label className="check"><input type="checkbox" checked={value.hero.approvedForPublicUse}
            onChange={event => update({ ...value, hero: { ...value.hero!, approvedForPublicUse: event.target.checked } })} />
            Confirmo que tenho autorização das pessoas retratadas para publicar esta foto na Home aberta a visitantes.</label>
          <button type="button" onClick={() => update({
            headline: value.headline, welcome: value.welcome, introduction: value.introduction,
          })}>Retirar foto do rascunho</button>
        </>}
  </fieldset>
}

function Preview({ section, preview }: { section: ContentSection; preview: ContentPreview }) {
  const draft = preview.draft
  const render = {
    home: () => null,
    story: () => <StoryBlocks content={draft as StoryContent} />,
    event: () => <><p className="editorial-text">{preview.eventPreview?.notice}</p><EventInformation content={preview.eventPreview ?? undefined} /></>,
    lodging: () => <LodgingItems content={draft as LodgingContent} />,
    faq: () => <FaqItems content={draft as FaqContent} />,
    playlist: () => <EventExtraContent section="playlist" content={draft as PlaylistContent} />,
    'dress-code': () => <EventExtraContent section="dress-code" content={draft as DressCodeContent} />,
  }
  return <section className="panel" aria-label="Prévia do rascunho"><h3>Prévia do rascunho · versão {preview.revision}</h3>{render[section]()}</section>
}

function CatalogPreview({ section, preview, close, trigger }: {
  section: 'playlist' | 'dress-code'; preview: ContentPreview; close: () => void; trigger: HTMLElement | null
}) {
  return <Dialog title="Como ficará no site para convidados" className="editorial-preview-dialog" close={close} returnFocus={trigger}
    headingContext={<p className="editorial-dialog-context">Prévia do rascunho · revisão {preview.revision}</p>}>
    <button className="editorial-close" type="button" onClick={close} autoFocus>Fechar</button>
    <p className="editorial-preview-description">Prévia do bloco de <strong>{section === 'playlist' ? 'Playlist' : 'Dress-code'}</strong> na página <strong>O evento</strong>. A publicação exige aprovação.</p>
    <div className="editorial-preview-site" role="region" aria-label="Prévia do rascunho">
      <header>Luzia &amp; Marcio</header>
      <div className="editorial-preview-hero"><small>O GRANDE DIA</small><h3>O nosso evento</h3><p>Um momento para celebrarmos juntos.</p></div>
      <div className="editorial-preview-content">
        <p>Prévia do rascunho salvo · revisão {preview.revision}. Informações definitivas de local e data dependem da DEC-010.</p>
        <h3>Informações para convidados</h3><p>Orientações do evento serão exibidas aqui quando aprovadas.</p>
        <details open><summary>{sectionNames[section]}</summary>
          {(preview.draft as PlaylistContent | DressCodeContent).sections.length ? section === 'playlist'
            ? <EventExtraContent section="playlist" content={preview.draft as PlaylistContent} />
            : <EventExtraContent section="dress-code" content={preview.draft as DressCodeContent} />
            : <p className="editorial-empty">Ainda não há conteúdo para exibir.</p>}
        </details>
      </div>
    </div>
  </Dialog>
}

function Editor({ path, section, state, ops, dirty, mark, discard, choose, context }: {
  path: string; section: ContentSection; state: ContentState; ops: Operations; dirty: boolean; mark: (value: boolean) => void
  discard: () => void; choose: (section: ContentSection) => void; context?: ReactNode
}) {
  const [draft, edit] = useState(state.draft ?? defaultContent[section])
  const [baseRevision, setBaseRevision] = useState(state.revision)
  const [preview, show] = useState<ContentPreview>()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewTrigger, setPreviewTrigger] = useState<HTMLElement | null>(null)
  if (!dirty && baseRevision !== state.revision) {
    setBaseRevision(state.revision)
    edit(state.draft ?? defaultContent[section])
    show(undefined)
    setPreviewOpen(false)
  }
  const hero = section === 'home' ? (draft as HomeContent).hero : undefined
  const heroUnapproved = Boolean(hero && (!hero.approvedForPublicUse || !hero.alt.trim()))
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
  function update(next: ContentDraft) { edit(next); mark(true); show(undefined); setPreviewOpen(false) }
  function save() {
    void ops.run(async () => { await request(path, 'PATCH', { revision: baseRevision, draft }); mark(false) }, 'Rascunho salvo.')
  }
  const published = state.publishedRevision === null ? 'Sem versão pública' : `Versão publicada ${state.publishedRevision}`
  const draftLabel = state.draft ? `Rascunho disponível · revisão ${state.revision}` : 'Sem rascunho'
  const catalog = section === 'playlist' || section === 'dress-code'
  const previewButton = <button aria-label="Pré-visualizar rascunho" disabled={!state.draft || dirty || ops.pending} onClick={event => {
    setPreviewTrigger(event.currentTarget)
    void ops.run(async () => {
      show(await get<ContentPreview>(`${path}/preview?revision=${state.revision}`))
      setPreviewOpen(true)
    }, 'Prévia carregada.')
  }}>{catalog ? 'Pré-visualizar' : 'Pré-visualizar rascunho'}</button>
  const publishButton = <button className={catalog ? 'primary' : undefined}
    disabled={!preview || dirty || ops.pending || heroUnapproved} onClick={publish}>{catalog ? 'Publicar versão' : 'Aprovar e publicar'}</button>
  const unpublish = <button className="editorial-danger" aria-label="Despublicar seção" disabled={state.publishedRevision === null || dirty || ops.pending}
    onClick={() => withdraw(false)}>{catalog ? 'Despublicar' : 'Despublicar seção'}</button>
  const remove = <button disabled={!state.draft || dirty || ops.pending} onClick={() => withdraw(true)}>Retirar conteúdo</button>
  const saveButton = <button type="button" className="primary" disabled={!dirty || ops.pending} onClick={save}>Salvar rascunho</button>
  const discardButton = <button type="button" disabled={!dirty || ops.pending} onClick={discard}>Descartar alterações</button>
  if (section === 'playlist' || section === 'dress-code') {
    const playlist = section === 'playlist'
    const groups: CatalogGroup[] = playlist
      ? (draft as PlaylistContent).sections.map(group => ({ id: group.id, title: group.title,
        items: group.tracks.map(track => ({ id: track.id, title: track.title, detail: track.artist })) }))
      : (draft as DressCodeContent).sections.map(group => ({ id: group.id, title: group.title, note: group.note,
        items: group.colors.map(color => ({ id: color.id, title: color.name, detail: color.note })) }))
    return <>
      <EditorialCatalog section={section} groups={groups} dirty={dirty} pending={ops.pending} confirm={ops.confirm} choose={choose}
        update={next => update(playlist ? { sections: next.map(group => ({ id: group.id, title: group.title,
          tracks: group.items.map(item => ({ id: item.id, title: item.title, artist: item.detail })) })) }
          : { sections: next.map(group => ({ id: group.id, title: group.title, note: group.note ?? '',
            colors: group.items.map(item => ({ id: item.id, name: item.title, note: item.detail })) })) })}
        status={<>{context}<div className="editorial-buttons">
          <span className="editorial-chip" role="status" data-dirty={dirty}>{dirty ? 'Alterações não salvas · salve o rascunho' : draftLabel}</span>
          <span className="editorial-chip" data-published={state.publishedRevision !== null}>{published}</span>
        </div></>}
        topActions={<>{previewButton}{publishButton}</>}
        bottomActions={<>{unpublish}{discardButton}{saveButton}</>} />
      <div className="editorial-secondary-actions">{remove}</div>
      {preview && previewOpen && <CatalogPreview section={section} preview={preview} trigger={previewTrigger} close={() => setPreviewOpen(false)} />}
    </>
  }
  if (section === 'home') {
    const value = draft as HomeContent
    const display = (preview?.draft as HomeContent | undefined) ?? value
    return <>
      <div className="editorial-home">
        <section>
          <h2>Capa da página inicial</h2>
          <p className="editorial-muted">Salve o rascunho e revise a prévia antes de publicar a foto.</p>
          <HomeMedia value={value} update={update} path={path} ops={ops} />
          <p className="editorial-muted">A foto usa a posição vertical definida para a Home.</p>
          <div className="actions editorial-home-actions">{discardButton}{saveButton}{previewButton}{publishButton}{unpublish}{remove}</div>
          <div className="editorial-home-status" role="status">
            <p>{dirty ? 'Há alterações ainda sem salvar.' : draftLabel}</p><p>{published}</p>
            {heroUnapproved && <p>Para publicar a foto, informe o texto alternativo e confirme a autorização de uso público.</p>}
          </div>
        </section>
        <section aria-label={preview ? 'Prévia do rascunho' : 'Composição da capa'}>
          <h3>Pré-visualização da página pública</h3>
          <div className="editorial-home-art">
            {display.hero && <img src={`${ADMIN_CONTENT_API}${path.slice('/content'.length)}/media/${display.hero.id}`}
              alt={display.hero.alt || 'Foto do rascunho sem texto alternativo'} />}
            <p>{display.headline}</p><strong>{display.welcome || 'Luzia & Marcio'}</strong><p>{display.introduction}</p>
          </div>
          <p className="editorial-muted">{preview ? `Rascunho salvo · revisão ${preview.revision}` : 'Composição de trabalho · salve o rascunho e abra a prévia para revisar a versão.'}</p>
        </section>
      </div>
      <fieldset disabled={ops.pending}><legend>Rascunho de página inicial</legend>
        <Fields section={section} state={state} draft={draft} update={update} />
      </fieldset>
    </>
  }
  return <>
    <p>{state.publishedRevision === null ? 'Sem versão pública' : `Versão publicada ${state.publishedRevision} · ${dateLabel(state.publishedAt!)}`}</p>
    {state.draft && <p>Rascunho disponível · revisão {state.revision}</p>}
    {dirty && <p role="status">Há alterações ainda sem salvar.</p>}
    <form onSubmit={event => {
      event.preventDefault()
      save()
    }}><fieldset disabled={ops.pending}>
      <legend>Rascunho de {sectionNames[section].toLowerCase()}</legend>
      <Fields section={section} state={state} draft={draft} update={update} />
      <button className="primary" disabled={!dirty}>Salvar rascunho</button>
    </fieldset></form>
    <div className="actions">
      {previewButton}{publishButton}{unpublish}{remove}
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

export function SiteContentAdmin({ events, dirty, mark, ...ops }: Operations & {
  events: EventOption[]; dirty: boolean; mark: (value: boolean) => void
}) {
  const [eventChoice, choose] = useState('')
  const [section, setSection] = useState<ContentSection>('home')
  const [editorVersion, resetEditor] = useState(0)
  const event = eventChoice || events[0]?.id
  const path = event ? `/content/${event}/${section}` : undefined
  const state = useQuery<ContentState>(path, ops.revision)
  const selection = useQuery<ContentSelection>('/content/selection', ops.revision)
  const selected = selection.data?.eventId === event
  useEffect(() => {
    if (!dirty) return
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty])
  function changeEditor(next: () => void) {
    if (!dirty) next()
    else ops.confirm('Descartar alterações sem salvar?', 'As alterações locais deste rascunho serão descartadas.', async () => {
      mark(false)
      next()
    })
  }
  const catalog = section === 'playlist' || section === 'dress-code'
  const chooseSection = (next: ContentSection) => {
    if (next !== section) changeEditor(() => setSection(next))
  }
  const eventField = <div className="field"><label htmlFor="site-content-event">{catalog ? 'Evento' : 'Evento do conteúdo'}</label>
        <select id="site-content-event" aria-label="Evento do conteúdo" value={event} disabled={ops.pending} onChange={change => {
          const value = change.target.value
          changeEditor(() => choose(value))
        }}>
          {events.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
        </select></div>
  return <section id="conteudo-admin" className={catalog || section === 'home' ? 'editorial-area' : 'panel'} aria-labelledby="site-content-admin-title">
    <h2 id="site-content-admin-title" className={catalog || section === 'home' ? 'editorial-visually-hidden' : undefined}>Conteúdo do site</h2>
    {!event ? <p>Configure um evento para editar o conteúdo do site.</p> : <>
      {(!catalog || !state.data) && eventField}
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
        <select id="site-content-section" value={section} disabled={ops.pending} onChange={change => {
          const value = change.target.value as ContentSection
          chooseSection(value)
        }}>
          {contentSections.slice(0, 2).map(item => <option key={item} value={item}>{sectionNames[item]}</option>)}
          <optgroup label="O evento">
            {contentSections.slice(2).map(item => <option key={item} value={item}>{sectionNames[item]}</option>)}
          </optgroup>
        </select></div>
      <QueryFeedback {...state} />
      {path && state.data && <>
        {!catalog && section !== 'home' && dirty && <button type="button" disabled={ops.pending} onClick={() => changeEditor(() => resetEditor(value => value + 1))}>Descartar alterações</button>}
        <Editor key={`${path}-${editorVersion}`} path={path} section={section}
          state={state.data} ops={{ ...ops, pending: ops.pending || Boolean(state.refreshing) }} dirty={dirty} mark={mark}
          discard={() => changeEditor(() => resetEditor(value => value + 1))} choose={chooseSection} context={catalog ? eventField : undefined} />
      </>}
      <ContentAudit key={event} event={event} revision={ops.revision} />
    </>}
  </section>
}
