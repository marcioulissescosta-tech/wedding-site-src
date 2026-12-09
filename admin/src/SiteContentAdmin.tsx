import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_CONTENT_API, contentLimits as limits, contentSections, defaultContent, isContentSection, sectionNames, type ContentDraft, type ContentPreview,
  type ContentSection, type ContentSelection, type ContentState, type FaqContent, type HomeContent,
  type LodgingContent, type StoryContent, type EventContent, type EventSchedule, type PlaylistContent, type DressCodeContent } from '../../shared/siteContent'
import { civilTimeFields, civilTimeInstant } from '../../shared/eventTime'
import { validateLodgingItem, type LodgingErrors } from '../../shared/contentValidation'
import { EventExtraContent } from '../../src/EventExtras'
import { EventCard } from '../../src/EventCard'
import { EventInformation, FaqItems, LodgingItems, StoryBlocks } from '../../src/SiteContentViews'
import { get, request } from './api'
import { dateLabel, Dialog, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import { EditorialCatalog, type CatalogGroup } from './EditorialCatalog'
import type { Confirm, Run } from './forms'
import { normalizedImage } from './normalize-image'
import './editorial.css'
import '../../src/event.css'
import '../../src/story.css'

type Operations = { revision: number; pending: boolean; run: Run; confirm: Confirm }

const sectionIcons: Record<ContentSection, string> = {
  home: '⌂', story: '♡', event: '▦', lodging: '⚑', faq: 'ⓘ', playlist: '♫', 'dress-code': '◈',
}

function eventSchedule(state: ContentState): EventSchedule {
  if (state.eventAt !== null) {
    try {
      const { date, time } = civilTimeFields(state.eventAt, state.timeZone)
      return { date, time, timeZone: state.timeZone }
    } catch { /* Allow a legacy fuso to be corrected in the form. */ }
  }
  return { date: '', time: '', timeZone: state.timeZone }
}

const lodgingLabels = {
  kind: 'Tipo de orientação', title: 'Título da orientação', body: 'Texto da orientação', url: 'Link externo HTTPS (opcional)',
} satisfies Record<keyof LodgingContent['items'][number], string>

function Field({ label, value, max, multi = false, set, error }: {
  label: string; value: string; max: number; multi?: boolean; set: (value: string) => void; error?: string
}) {
  const id = useId()
  const errorId = error ? id + '-error' : undefined
  return <div className="field"><label htmlFor={id}>{label}</label>
    {multi ? <textarea id={id} rows={3} maxLength={max} value={value} onChange={event => set(event.target.value)}
      aria-invalid={error ? true : undefined} aria-describedby={errorId} />
      : <input id={id} maxLength={max} value={value} onChange={event => set(event.target.value)}
        aria-invalid={error ? true : undefined} aria-describedby={errorId} />}
    {error && <small className="editorial-field-error" id={errorId}>{error}</small>}
  </div>
}

function Rows<T>({ items, label, maximum, blank, update, summarize, thumbnail, children }: {
  items: T[]; label: string; maximum: number; blank: () => T; update: (items: T[]) => void; summarize: (item: T) => string
  thumbnail?: (item: T) => ReactNode
  children: (item: T, change: (item: T) => void, index: number) => ReactNode
}) {
  const [editing, setEditing] = useState<number | null>(null)
  const editorId = useId()
  function move(from: number, to: number) {
    const next = [...items]
    const [row] = next.splice(from, 1)
    next.splice(to, 0, row)
    update(next)
    if (editing === from) setEditing(to)
    else if (editing === to) setEditing(from)
  }
  function remove(index: number) {
    update(items.filter((_, position) => position !== index))
    if (editing === index) setEditing(null)
    else if (editing !== null && editing > index) setEditing(editing - 1)
  }
  const name = label.toLowerCase()
  return <>
    <ol className="editorial-rows">{items.map((row, index) => <li key={index}>
      <div className="editorial-row-header">
        {thumbnail
          ? <div className="editorial-row-title">{thumbnail(row)}<strong>{summarize(row).trim() || `${label} ${index + 1} sem título`}</strong></div>
          : <strong>{summarize(row).trim() || `${label} ${index + 1} sem título`}</strong>}
        <div className="actions">
          <button type="button" aria-expanded={editing === index} aria-controls={editing === index ? editorId : undefined}
            onClick={() => setEditing(editing === index ? null : index)}>{editing === index ? 'Fechar edição' : `Editar ${name}`}</button>
          <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)}>Subir {name}</button>
          <button type="button" disabled={index + 1 >= items.length} onClick={() => move(index, index + 1)}>Descer {name}</button>
          <button type="button" onClick={() => remove(index)}>Remover {name}</button>
        </div>
      </div>
      {editing === index && <fieldset className="editorial-row-fields" id={editorId}>
        <legend>{label} {index + 1}</legend>
        {children(row, next => update(items.map((item, position) => index === position ? next : item)), index)}
      </fieldset>}
    </li>)}</ol>
    <button type="button" disabled={items.length >= maximum} onClick={() => { update([...items, blank()]); setEditing(items.length) }}>
      Adicionar {name}
    </button>
  </>
}

function Fields({ section, state, draft, update, path, ops, lodgingErrors }: {
  section: ContentSection; state: ContentState; draft: ContentDraft; update: (value: ContentDraft) => void; path: string; ops: Operations
  lodgingErrors?: LodgingErrors[]
}) {
  const kindErrorId = useId()
  switch (section) {
    case 'home': {
      const value = draft as HomeContent
      return <>
        <Field label="Chamada" value={value.headline} max={limits.short} set={headline => update({ ...value, headline })} />
        <Field label="Boas-vindas" value={value.welcome} max={limits.short} set={welcome => update({ ...value, welcome })} />
        <Field label="Introdução" value={value.introduction} max={limits.introduction} multi set={introduction => update({ ...value, introduction })} />
      </>
    }
    case 'story': return <Rows<StoryContent['blocks'][number]> items={(draft as StoryContent).blocks} label="Bloco" maximum={limits.story}
      blank={() => ({ title: '', body: '' })} update={blocks => update({ blocks })} summarize={row => row.title}
      thumbnail={row => row.image && <img className="editorial-block-thumbnail" src={editorialMediaPath(path, row.image.id)} alt="" />}>
      {(row, edit) => <>
        <Field label="Título do bloco" value={row.title} max={limits.short} set={title => edit({ ...row, title })} />
        <Field label="Texto da história" value={row.body} max={limits.body} multi set={body => edit({ ...row, body })} />
        <EditorialImageInput label="Imagem do bloco" path={path} ops={ops}
          received={id => edit({ ...row, image: { id, alt: '' } })} />
        {row.image && <><Field label="Texto alternativo da imagem (opcional)" value={row.image.alt} max={160}
          set={alt => { if (row.image) edit({ ...row, image: { ...row.image, alt } }) }} />
          <p className="editorial-muted">Descreva a imagem se ela acrescentar informação à história. Deixe em branco se for decorativa.</p>
          <button type="button" onClick={() => edit({ title: row.title, body: row.body })}>Remover imagem do bloco</button>
        </>}
      </>}
    </Rows>
    case 'event': {
      const value = draft as EventContent
      const schedule = value.schedule ?? eventSchedule(state)
      const editSchedule = (change: Partial<EventSchedule>) => update({ ...value, schedule: { ...schedule, ...change } })
      return <>
        <section className="editorial-fields"><h3>Avisos e instruções</h3>
          <Field label="Aviso do evento" value={value.notice} max={limits.introduction} multi set={notice => update({ ...value, notice })} />
          <Field label="Instruções gerais" value={value.instructions} max={limits.body} multi set={instructions => update({ ...value, instructions })} />
        </section>
        <section className="editorial-fields"><h3>Cerimônia e recepção</h3>
          <p>A data e a hora são interpretadas no fuso escolhido. Os dados passam a valer no evento após aprovação e publicação.</p>
          <label className="field">Data do casamento<input type="date" value={schedule.date}
            onChange={event => editSchedule({ date: event.target.value })} /></label>
          <label className="field">Horário do casamento<input type="time" value={schedule.time}
            onChange={event => editSchedule({ time: event.target.value })} /></label>
          <Field label="Fuso horário do casamento (IANA)" value={schedule.timeZone} max={100}
            set={timeZone => editSchedule({ timeZone })} />
        </section>
        <section className="editorial-fields"><h3>Local e endereço</h3>
          <p>{state.detailsEnabled ? 'Para divulgar o local, preencha o nome e o endereço. Você também pode publicar apenas a data e a hora.'
            : 'Data, horário, fuso, local e mapa podem ser guardados no rascunho. Sua publicação depende da aprovação da DEC-010.'}</p>
          <Field label="Nome do local" value={value.venue} max={limits.short} set={venue => update({ ...value, venue })} />
          <Field label="Endereço completo" value={value.address} max={limits.address} set={address => update({ ...value, address })} />
        </section>
        <section className="editorial-fields"><h3>Configurações complementares</h3>
          <label className="check"><input type="checkbox" checked={value.map} onChange={event => update({ ...value, map: event.target.checked })} />
            Incluir link externo para o endereço revisado no mapa</label>
        </section>
      </>
    }
    case 'lodging': return <Rows<LodgingContent['items'][number]> items={(draft as LodgingContent).items} label="Orientação" maximum={limits.lodging}
      blank={() => ({ kind: 'LODGING', title: '', body: '', url: '' })} update={items => update({ items })}
      summarize={row => row.title ? `${row.kind === 'LODGING' ? 'Hospedagem' : 'Transporte'} · ${row.title}` : ''}>
      {(row, edit, index) => <>
        <label>{lodgingLabels.kind} <select value={row.kind} onChange={event => edit({ ...row, kind: event.target.value as typeof row.kind })}
          aria-invalid={lodgingErrors?.[index]?.kind ? true : undefined}
          aria-describedby={lodgingErrors?.[index]?.kind ? kindErrorId : undefined}>
          <option value="LODGING">Hospedagem</option><option value="TRANSPORT">Transporte</option>
        </select></label>
        {lodgingErrors?.[index]?.kind && <small className="editorial-field-error" id={kindErrorId}>{lodgingErrors[index].kind}</small>}
        <Field label={lodgingLabels.title} value={row.title} max={limits.short} set={title => edit({ ...row, title })}
          error={lodgingErrors?.[index]?.title} />
        <Field label={lodgingLabels.body} value={row.body} max={limits.body} multi set={body => edit({ ...row, body })}
          error={lodgingErrors?.[index]?.body} />
        <Field label={lodgingLabels.url} value={row.url} max={limits.lodgingUrl} set={url => edit({ ...row, url })}
          error={lodgingErrors?.[index]?.url} />
      </>}
    </Rows>
    case 'faq': return <Rows items={(draft as FaqContent).items} label="Pergunta" maximum={limits.faq}
      blank={() => ({ question: '', answer: '' })} update={items => update({ items })} summarize={row => row.question}>
      {(row, edit) => <>
        <Field label="Pergunta do FAQ" value={row.question} max={limits.address} set={question => edit({ ...row, question })} />
        <Field label="Resposta do FAQ" value={row.answer} max={limits.body} multi set={answer => edit({ ...row, answer })} />
      </>}
    </Rows>
    default: return null
  }
}

const editorialMediaPath = (path: string, id: string) => `/api/admin${path}/media/${id}`

function EditorialImageInput({ label, path, ops, received }: {
  label: string; path: string; ops: Operations; received: (id: string) => void
}) {
  return <label className="field">{label}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const image = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!image) return
          void ops.run(async () => {
            const body = await normalizedImage(image)
            const response = await fetch('/api/admin' + path + '/media', { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body,
              mode: 'same-origin', credentials: 'same-origin', redirect: 'error', referrerPolicy: 'origin', cache: 'no-store' })
            if (!response.ok) throw new Error((await response.json() as { error: string }).error)
            const { id } = await response.json() as { id: string }
            received(id)
          }, 'Foto recebida. Salve o rascunho para incluí-la na prévia.')
        }} /></label>
}

function HomeMedia({ value, update, path, ops }: {
  value: HomeContent; update: (value: HomeContent) => void; path: string; ops: Operations
}) {
  return <fieldset disabled={ops.pending}>
        <EditorialImageInput label="Foto principal da Home" path={path} ops={ops}
          received={id => update({ ...value, hero: { id, alt: '', approvedForPublicUse: false } })} />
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

function Preview({ section, preview, path, detailsEnabled }: {
  section: ContentSection; preview: ContentPreview; path: string; detailsEnabled: boolean
}) {
  const draft = preview.draft
  const render = {
    home: () => null,
    story: () => <StoryBlocks content={draft as StoryContent} editorial renderImage={image =>
      <img src={editorialMediaPath(path, image.id)} alt={image.alt} />} />,
    event: () => <>
      {!detailsEnabled && preview.eventPreview?.details && <p>Data, horário e local estão visíveis nesta prévia privada. A publicação desses campos depende da aprovação da DEC-010.</p>}
      <p className="editorial-text">{preview.eventPreview?.notice}</p><EventInformation content={preview.eventPreview ?? undefined} />
    </>,
    lodging: () => <LodgingItems content={draft as LodgingContent} />,
    faq: () => <FaqItems content={draft as FaqContent} />,
    playlist: () => <EventExtraContent section="playlist" content={draft as PlaylistContent} />,
    'dress-code': () => <EventExtraContent section="dress-code" content={draft as DressCodeContent} />,
  }
  return <section className="editorial-surface editorial-document-preview" aria-label="Prévia do rascunho">
    <header className="editorial-surface-head"><h3>Prévia do rascunho · versão {preview.revision}</h3></header>
    <div className="editorial-document-preview-body">{render[section]()}</div>
  </section>
}

function CatalogPreview({ section, preview, close, trigger }: {
  section: 'playlist' | 'dress-code'; preview: ContentPreview; close: () => void; trigger: HTMLElement | null
}) {
  return <Dialog title="Como ficará no site para convidados" className="editorial-preview-dialog" close={close} returnFocus={trigger}
    headingContext={<p className="editorial-dialog-context">Prévia do rascunho · revisão {preview.revision}</p>}>
    <button className="editorial-close" type="button" onClick={close} autoFocus>Fechar</button>
    <div className="editorial-preview-content" role="region" aria-label="Prévia do rascunho">
      <EventCard title={sectionNames[section]} icon={section === 'playlist' ? '🎵' : '🌿'}>
        <div className="event-catalog"><EventExtraContent section={section} content={preview.draft as PlaylistContent | DressCodeContent} /></div>
      </EventCard>
    </div>
  </Dialog>
}

function Editor({ path, section, state, ops, dirty, mark, discard, selected }: {
  path: string; section: ContentSection; state: ContentState; ops: Operations; dirty: boolean; mark: (value: boolean) => void
  discard: () => void; selected: boolean
}) {
  const [draft, edit] = useState(state.draft ?? defaultContent[section])
  const [baseRevision, setBaseRevision] = useState(state.revision)
  const [preview, show] = useState<ContentPreview>()
  const [scheduleError, setScheduleError] = useState('')
  const [showLodgingErrors, setShowLodgingErrors] = useState(false)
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
  const publishesSavedDraft = section === 'story' || section === 'lodging'
  const publishRevision = publishesSavedDraft ? state.revision : preview?.revision
  const canPublish = Boolean(state.draft && publishRevision === state.revision && !dirty && !ops.pending
    && !heroUnapproved)
  const needsSaveToPublish = publishesSavedDraft && (dirty || !state.draft)
  const eventDraft = section === 'event' ? draft as EventContent : undefined
  const lodgingItems = section === 'lodging' ? (draft as LodgingContent).items : undefined
  const lodgingErrors = lodgingItems?.map(row => validateLodgingItem(row).errors)
  const invalidLodging = lodgingErrors?.some(errors => Object.keys(errors).length > 0)
  const editorialOnly = Boolean(eventDraft && (!state.detailsEnabled || !preview?.eventPreview?.details)
    && (eventDraft.schedule || eventDraft.venue || eventDraft.address || eventDraft.map))
  function publish() {
    if (!canPublish || publishRevision === undefined) return
    const visibility = selected ? 'O site exibirá a revisão aprovada deste evento.'
      : 'Selecione este evento para que os convidados dele possam ver a publicação.'
    ops.confirm(editorialOnly ? 'Publicar avisos e instruções?' : 'Aprovar e publicar o rascunho?',
      editorialOnly ? `Os dados de data, local e mapa ficam no rascunho. ${visibility}` : visibility, async () => {
        await ops.run(async () => { await request(path + '/publish', 'POST', {
          revision: publishRevision, approve: true, ...(editorialOnly ? { editorialOnly: true } : {}),
        }) }, selected ? 'Versão aprovada e publicada.' : 'Versão aprovada. Selecione este evento para exibi-la no site.')
      })
  }
  function withdraw(remove: boolean) {
    ops.confirm(remove ? 'Retirar conteúdo da seção?' : 'Despublicar a seção?',
      remove ? 'O rascunho e a publicação serão removidos da seção.' : 'A publicação sairá do site e o rascunho ficará disponível no painel.',
      async () => { await ops.run(async () => { await request(remove ? path : path + '/unpublish', remove ? 'DELETE' : 'POST', { revision: state.revision }) },
        remove ? 'Conteúdo retirado.' : 'Seção despublicada.') })
  }
  function update(next: ContentDraft) { edit(next); mark(true); show(undefined); setPreviewOpen(false); setScheduleError('') }
  function save() {
    if (invalidLodging) { setShowLodgingErrors(true); return }
    setShowLodgingErrors(false)
    if (eventDraft?.schedule) {
      const { date, time, timeZone } = eventDraft.schedule
      try { civilTimeInstant(date, time, timeZone) } catch (error) {
        setScheduleError(error instanceof Error ? error.message : 'Confira a data, o horário e o fuso do casamento.')
        return
      }
    }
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
  const publishButton = <button className="primary"
    aria-describedby={needsSaveToPublish ? 'editorial-draft-status' : undefined}
    disabled={!canPublish} onClick={publish}>
    {editorialOnly ? 'Publicar avisos e instruções' : catalog ? 'Publicar versão' : 'Aprovar e publicar'}</button>
  const unpublish = <button type="button" className="editorial-danger" aria-label="Despublicar seção" disabled={state.publishedRevision === null || dirty || ops.pending}
    onClick={() => withdraw(false)}>{catalog ? 'Despublicar' : 'Despublicar seção'}</button>
  const remove = <button disabled={!state.draft || dirty || ops.pending} onClick={() => withdraw(true)}>Retirar conteúdo</button>
  const saveButton = <button type="button" className="primary" disabled={!dirty || ops.pending} onClick={save}>Salvar rascunho</button>
  const discardButton = <button type="button" disabled={!dirty || ops.pending} onClick={discard}>Descartar alterações</button>
  const status = <div className="editorial-buttons">
    <span className="editorial-chip" role="status" id={needsSaveToPublish ? 'editorial-draft-status' : undefined}
      data-dirty={dirty}>{dirty ? 'Alterações não salvas · salve o rascunho' : draftLabel}</span>
    <span className="editorial-chip" data-published={state.publishedRevision !== null}>{published}</span>
  </div>
  if (section === 'playlist' || section === 'dress-code') {
    const playlist = section === 'playlist'
    const groups: CatalogGroup[] = playlist
      ? (draft as PlaylistContent).sections.map(group => ({ id: group.id, title: group.title,
        items: group.tracks.map(track => ({ id: track.id, title: track.title, detail: track.artist })) }))
      : (draft as DressCodeContent).sections.map(group => ({ id: group.id, title: group.title, note: group.note,
        items: group.colors.map(color => ({ id: color.id, title: color.name, detail: color.note, swatches: color.swatches })) }))
    return <>
      <EditorialCatalog section={section} groups={groups} dirty={dirty} pending={ops.pending} confirm={ops.confirm}
        update={next => update(playlist ? { sections: next.map(group => ({ id: group.id, title: group.title,
          tracks: group.items.map(item => ({ id: item.id, title: item.title, artist: item.detail })) })) }
          : { sections: next.map(group => ({ id: group.id, title: group.title, note: group.note ?? '',
            colors: group.items.map(item => ({ id: item.id, name: item.title, note: item.detail,
              ...(item.swatches ? { swatches: item.swatches } : {}) })) })) })}
        status={status}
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
          <fieldset disabled={ops.pending}><legend>Rascunho de página inicial</legend>
            <Fields section={section} state={state} draft={draft} update={update} path={path} ops={ops} />
          </fieldset>
          <div className="actions">{discardButton}{saveButton}</div>
          {status}
          {heroUnapproved && <p className="editorial-muted">Para publicar a foto, informe o texto alternativo e confirme a autorização de uso público.</p>}
        </section>
        <section aria-label={preview ? 'Prévia do rascunho' : 'Composição da capa'}>
          <h3>Pré-visualização da página pública</h3>
          <div className="editorial-home-art">
            {display.hero && <img src={`${ADMIN_CONTENT_API}${path.slice('/content'.length)}/media/${display.hero.id}`}
              alt={display.hero.alt || 'Foto do rascunho sem texto alternativo'} />}
            <p>{display.headline || 'Nosso casamento'}</p><strong>Luzia &amp; Marcio</strong><p>{display.introduction}</p>
          </div>
          {display.welcome && <p className="editorial-home-welcome">{display.welcome}</p>}
          <p className="editorial-muted">{preview ? `Rascunho salvo · revisão ${preview.revision}` : 'Composição de trabalho · salve o rascunho e abra a prévia para revisar a versão.'}</p>
          <div className="actions">{previewButton}{publishButton}</div>
          <div className="actions">{unpublish}{remove}</div>
        </section>
      </div>
    </>
  }
  return <div className="editorial-editor">
    <header className="editorial-title">
      <h2>{sectionNames[section]}</h2>
      <div className="editorial-buttons">{previewButton}{publishButton}</div>
    </header>
    <form className="editorial-surface" onSubmit={event => { event.preventDefault(); if (dirty && !ops.pending) save() }}>
      <header className="editorial-surface-head"><h3 id="editorial-draft-title">Rascunho</h3>{status}</header>
      <fieldset className="editorial-editor-fields" aria-labelledby="editorial-draft-title" disabled={ops.pending}>
        <Fields section={section} state={state} draft={draft} update={update} path={path} ops={ops}
          lodgingErrors={showLodgingErrors ? lodgingErrors : undefined} />
        {scheduleError && <p role="alert">{scheduleError}</p>}
        {showLodgingErrors && invalidLodging && <div className="editorial-field-error" role="alert">
          <strong>Corrija os campos indicados para salvar o rascunho.</strong>
          <ul>{lodgingErrors?.map((errors, index) => Object.keys(errors).length > 0 && <li key={index}>
            <strong>Orientação {index + 1}{lodgingItems?.[index]?.title.trim() ? ` · ${lodgingItems[index].title.trim()}` : ''}</strong>
            <ul>{(Object.keys(errors) as (keyof LodgingErrors)[]).map(field =>
              <li key={field}>{lodgingLabels[field]} — {errors[field]}</li>)}</ul>
          </li>)}</ul>
        </div>}
      </fieldset>
      <div className="editorial-buttons editorial-editor-footer">
        {unpublish}{discardButton}<button type="submit" className="primary" disabled={!dirty || ops.pending}>Salvar rascunho</button>
      </div>
    </form>
    <div className="editorial-secondary-actions">{remove}</div>
    {preview && <Preview section={section} preview={preview} path={path} detailsEnabled={state.detailsEnabled} />}
  </div>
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
  const [section, setSection] = useState<ContentSection>(() => {
    const value = new URLSearchParams(window.location.search).get('secao')
    return value && isContentSection(value) ? value : 'home'
  })
  const [editorVersion, resetEditor] = useState(0)
  const sectionMenu = useRef<HTMLElement>(null)
  const selection = useQuery<ContentSelection>('/content/selection', ops.revision)
  const suggestedEvent = events.find(item => item.id === selection.data?.eventId) ?? events[0]
  const event = selection.data || selection.error ? events.find(item => item.id === eventChoice)?.id ?? suggestedEvent?.id : undefined
  const path = event ? `/content/${event}/${section}` : undefined
  const state = useQuery<ContentState>(path, ops.revision)
  const selected = selection.data?.eventId === event
  useEffect(() => {
    const menu = sectionMenu.current
    const active = menu?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!menu || !active) return
    const bounds = menu.getBoundingClientRect()
    const link = active.getBoundingClientRect()
    if (link.right > bounds.right) menu.scrollLeft += link.right - bounds.right
    else if (link.left < bounds.left) menu.scrollLeft += link.left - bounds.left
  }, [event, section])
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
  const eventField = <div className="field"><label htmlFor="site-content-event">Evento do conteúdo</label>
        <select id="site-content-event" aria-label="Evento do conteúdo" value={event} disabled={ops.pending} onChange={change => {
          const value = change.target.value
          changeEditor(() => choose(value))
        }}>
          {events.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
        </select></div>
  return <section id="conteudo-admin" className="editorial-area" aria-label="Conteúdo do site">
    {!event ? selection.data || selection.error ? <p>Configure um evento para editar o conteúdo do site.</p>
      : <QueryFeedback {...selection} /> : <>
      {eventField}
      <QueryFeedback {...selection} />
      {selection.data && <div className="editorial-site-selection">
        <p>{selected ? 'Este é o evento selecionado para o site público.' : selection.data.eventId
          ? `Evento ativo no site: ${selection.data.eventId}. As publicações deste editor aguardam a seleção do evento.`
          : 'Nenhum evento selecionado. As publicações aguardam a seleção do evento.'}</p>
        <button type="button" className={selected ? undefined : 'primary'} disabled={selected || ops.pending || selection.refreshing} onClick={() => ops.confirm('Selecionar este evento para o site?',
          'O site passará a exibir somente as versões aprovadas do evento selecionado.',
          async () => { await ops.run(async () => {
            await request('/content/selection', 'POST', { eventId: event, revision: selection.data?.revision, approve: true })
          }, 'Evento selecionado para o site público.') })}>Selecionar evento para o site</button>
      </div>}
      <nav className="editorial-tabs" ref={sectionMenu} aria-label="Seções do site">
        {contentSections.map(item => {
          const href = item === 'home' ? '/conteudo' : `/conteudo?secao=${item}`
          return <a key={item} href={href} tabIndex={0} aria-current={section === item ? 'page' : undefined}
            aria-disabled={ops.pending || undefined} onClick={event => {
              if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              if (ops.pending || item === section) return
              changeEditor(() => { window.history.replaceState(null, '', href); setSection(item) })
            }}><span aria-hidden="true">{sectionIcons[item]} </span>{sectionNames[item]}</a>
        })}
      </nav>
      <QueryFeedback {...state} />
      {path && state.data &&
        <Editor key={`${path}-${editorVersion}`} path={path} section={section}
          state={state.data} ops={{ ...ops, pending: ops.pending || Boolean(state.refreshing) }} dirty={dirty} mark={mark} selected={selected}
          discard={() => changeEditor(() => resetEditor(value => value + 1))} />}
      <ContentAudit key={event} event={event} revision={ops.revision} />
    </>}
  </section>
}
